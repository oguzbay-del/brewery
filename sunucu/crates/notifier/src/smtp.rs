//! Plain SMTP client (no TLS, no authentication) for mailpit and trusted in-cluster relays.
//! The API has its own copy for sign-in mail (`api::auth::email`).

use std::time::Duration;

use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    net::TcpStream,
};

const TIMEOUT: Duration = Duration::from_secs(10);

/// SMTP relay settings.
#[derive(Debug, Clone)]
pub struct SmtpConfig {
    /// Relay host.
    pub host: String,
    /// Relay port.
    pub port: u16,
    /// Sender address.
    pub from: String,
}

/// One mail. Subject and text are ASCII.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Mail {
    /// Recipient.
    pub to: String,
    /// Subject.
    pub subject: String,
    /// Plain text body.
    pub text: String,
}

fn safe(s: &str) -> bool {
    !s.is_empty() && !s.contains(['\r', '\n', '<', '>', ' ']) && s.contains('@')
}

/// Sends a mail.
///
/// # Errors
/// A text that says what failed.
pub async fn send(cfg: &SmtpConfig, mail: &Mail) -> Result<(), String> {
    if !safe(&mail.to) || !safe(&cfg.from) || mail.subject.contains(['\r', '\n']) {
        return Err("refused unsafe header value".to_owned());
    }
    match tokio::time::timeout(TIMEOUT, converse(cfg, mail)).await {
        Ok(Ok(())) => Ok(()),
        Ok(Err(e)) => Err(format!("smtp: {e}")),
        Err(_) => Err("smtp: timeout".to_owned()),
    }
}

async fn converse(cfg: &SmtpConfig, mail: &Mail) -> std::io::Result<()> {
    let stream = TcpStream::connect((cfg.host.as_str(), cfg.port)).await?;
    let (read, mut write) = stream.into_split();
    let mut read = BufReader::new(read);
    expect(&mut read, 220).await?;
    command(&mut write, &mut read, "EHLO demleme.local", 250).await?;
    command(
        &mut write,
        &mut read,
        &format!("MAIL FROM:<{}>", cfg.from),
        250,
    )
    .await?;
    command(
        &mut write,
        &mut read,
        &format!("RCPT TO:<{}>", mail.to),
        250,
    )
    .await?;
    command(&mut write, &mut read, "DATA", 354).await?;
    let sent_at = chrono::Utc::now().format("%a, %d %b %Y %H:%M:%S +0000");
    let mut data = format!(
        "From: <{}>\r\nTo: <{}>\r\nSubject: {}\r\nDate: {sent_at}\r\nMIME-Version: 1.0\r\n\
         Content-Type: text/plain; charset=us-ascii\r\n\r\n",
        cfg.from, mail.to, mail.subject
    );
    for line in mail.text.lines() {
        if line.starts_with('.') {
            data.push('.');
        }
        data.push_str(line);
        data.push_str("\r\n");
    }
    data.push_str(".\r\n");
    write.write_all(data.as_bytes()).await?;
    expect(&mut read, 250).await?;
    let _ = write.write_all(b"QUIT\r\n").await;
    Ok(())
}

async fn command<R, W>(write: &mut W, read: &mut R, line: &str, ok: u16) -> std::io::Result<()>
where
    R: AsyncBufReadExt + Unpin,
    W: AsyncWriteExt + Unpin,
{
    write.write_all(line.as_bytes()).await?;
    write.write_all(b"\r\n").await?;
    expect(read, ok).await
}

async fn expect<R: AsyncBufReadExt + Unpin>(read: &mut R, ok: u16) -> std::io::Result<()> {
    loop {
        let mut line = String::new();
        if read.read_line(&mut line).await? == 0 {
            return Err(std::io::Error::new(
                std::io::ErrorKind::UnexpectedEof,
                "relay closed the connection",
            ));
        }
        let code: u16 = line.get(..3).and_then(|c| c.parse().ok()).unwrap_or(0);
        if line.as_bytes().get(3) == Some(&b'-') {
            continue;
        }
        return if code == ok {
            Ok(())
        } else {
            Err(std::io::Error::other(format!(
                "unexpected reply: {}",
                line.trim_end()
            )))
        };
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use std::io;

    use tokio::{
        io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
        net::TcpListener,
        task::JoinHandle,
    };

    use super::{Mail, SmtpConfig, send};

    /// Replies of a healthy relay: EHLO, MAIL, RCPT, DATA and end of the data block.
    const OK_REPLIES: [&str; 5] = ["250 ok", "250 ok", "250 ok", "354 go", "250 queued"];

    /// Fake relay on `127.0.0.1` that records each line it receives without the line ending.
    struct Fake {
        config: SmtpConfig,
        seen: JoinHandle<io::Result<Vec<String>>>,
    }

    impl Fake {
        /// Starts a relay that sends `greeting`, then one reply of `replies` per command.
        /// The relay closes the connection when the replies run out.
        async fn start(greeting: &'static str, replies: Vec<&'static str>) -> Self {
            let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
            let port = listener.local_addr().unwrap().port();
            let seen = tokio::spawn(serve(listener, greeting, replies));
            Self {
                config: SmtpConfig {
                    host: "127.0.0.1".to_owned(),
                    port,
                    from: "noreply@demleme.local".to_owned(),
                },
                seen,
            }
        }

        /// Waits for the relay and returns the lines it recorded.
        async fn lines(self) -> Vec<String> {
            self.seen.await.unwrap().unwrap()
        }
    }

    /// Accepts one connection and answers it with the script.
    async fn serve(
        listener: TcpListener,
        greeting: &'static str,
        replies: Vec<&'static str>,
    ) -> io::Result<Vec<String>> {
        let (stream, _) = listener.accept().await?;
        let (reader, mut writer) = stream.into_split();
        let mut reader = BufReader::new(reader);
        let mut replies = replies.into_iter();
        let mut lines = Vec::new();
        writer.write_all(greeting.as_bytes()).await?;
        loop {
            let mut raw = String::new();
            if reader.read_line(&mut raw).await? == 0 {
                break;
            }
            let line = raw.trim_end_matches(['\r', '\n']).to_owned();
            let data = line == "DATA";
            let quit = line == "QUIT";
            lines.push(line);
            if quit {
                break;
            }
            if let Some(reply) = replies.next() {
                writer.write_all(format!("{reply}\r\n").as_bytes()).await?;
            } else {
                break;
            }
            if !data {
                continue;
            }
            if !read_data(&mut reader, &mut lines).await? {
                break;
            }
            if let Some(reply) = replies.next() {
                writer.write_all(format!("{reply}\r\n").as_bytes()).await?;
            } else {
                break;
            }
        }
        Ok(lines)
    }

    /// Reads the data block up to and including the terminator line.
    /// Returns `false` when the client closes the connection first.
    async fn read_data<R: AsyncBufReadExt + Unpin>(
        reader: &mut R,
        lines: &mut Vec<String>,
    ) -> io::Result<bool> {
        loop {
            let mut raw = String::new();
            if reader.read_line(&mut raw).await? == 0 {
                return Ok(false);
            }
            let line = raw.trim_end_matches(['\r', '\n']).to_owned();
            let end = line == ".";
            lines.push(line);
            if end {
                return Ok(true);
            }
        }
    }

    fn mail() -> Mail {
        Mail {
            to: "biraci@example.com".to_owned(),
            subject: "Batch alert".to_owned(),
            text: "line one\nline two".to_owned(),
        }
    }

    #[tokio::test]
    async fn sends_commands_headers_and_body_in_order() {
        let fake = Fake::start("220 ready\r\n", OK_REPLIES.to_vec()).await;
        send(&fake.config, &mail()).await.unwrap();
        let lines = fake.lines().await;
        assert_eq!(lines.len(), 15);
        assert_eq!(lines[0], "EHLO demleme.local");
        assert_eq!(lines[1], "MAIL FROM:<noreply@demleme.local>");
        assert_eq!(lines[2], "RCPT TO:<biraci@example.com>");
        assert_eq!(lines[3], "DATA");
        assert_eq!(lines[4], "From: <noreply@demleme.local>");
        assert_eq!(lines[5], "To: <biraci@example.com>");
        assert_eq!(lines[6], "Subject: Batch alert");
        let date = &lines[7];
        assert!(date.starts_with("Date: "), "{date}");
        assert_eq!(lines[8], "MIME-Version: 1.0");
        assert_eq!(lines[9], "Content-Type: text/plain; charset=us-ascii");
        assert_eq!(lines[10], "");
        assert_eq!(lines[11], "line one");
        assert_eq!(lines[12], "line two");
        assert_eq!(lines[13], ".");
        assert_eq!(lines[14], "QUIT");
    }

    #[tokio::test]
    async fn dot_stuffs_a_body_line_that_starts_with_a_dot() {
        let fake = Fake::start("220 ready\r\n", OK_REPLIES.to_vec()).await;
        let mail = Mail {
            to: "biraci@example.com".to_owned(),
            subject: "Log".to_owned(),
            text: ".\n..two\nend".to_owned(),
        };
        send(&fake.config, &mail).await.unwrap();
        let lines = fake.lines().await;
        assert_eq!(lines[11], "..");
        assert_eq!(lines[12], "...two");
        assert_eq!(lines[13], "end");
        assert_eq!(lines[14], ".");
        assert_eq!(lines[15], "QUIT");
    }

    #[tokio::test]
    async fn a_refused_recipient_is_an_error() {
        let replies = vec!["250 ok", "250 ok", "550 5.1.1 no such user"];
        let fake = Fake::start("220 ready\r\n", replies).await;
        let err = send(&fake.config, &mail()).await.unwrap_err();
        assert!(err.contains("550"), "{err}");
        assert!(err.contains("unexpected reply"), "{err}");
        let lines = fake.lines().await;
        assert_eq!(lines.len(), 3);
        assert_eq!(lines[2], "RCPT TO:<biraci@example.com>");
    }

    #[tokio::test]
    async fn accepts_a_multi_line_greeting() {
        let greeting = "220-first line\r\n220 ready\r\n";
        let fake = Fake::start(greeting, OK_REPLIES.to_vec()).await;
        send(&fake.config, &mail()).await.unwrap();
        let lines = fake.lines().await;
        assert_eq!(lines[0], "EHLO demleme.local");
        assert_eq!(lines.len(), 15);
    }

    #[tokio::test]
    async fn refuses_a_line_break_in_a_header_value() {
        // No relay: the check must refuse the mail before it connects.
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        drop(listener);
        let config = SmtpConfig {
            host: "127.0.0.1".to_owned(),
            port,
            from: "noreply@demleme.local".to_owned(),
        };
        let base = mail();
        let bad_mails = [
            Mail {
                to: "biraci@example.com\r\nBcc: x@example.com".to_owned(),
                ..base.clone()
            },
            Mail {
                subject: "Alert\nBcc: x@example.com".to_owned(),
                ..base.clone()
            },
        ];
        for bad_mail in bad_mails {
            let err = send(&config, &bad_mail).await.unwrap_err();
            assert_eq!(err, "refused unsafe header value");
        }
        let bad_config = SmtpConfig {
            from: "noreply@demleme.local\r\nBcc: x@example.com".to_owned(),
            ..config
        };
        let err = send(&bad_config, &base).await.unwrap_err();
        assert_eq!(err, "refused unsafe header value");
    }

    #[tokio::test]
    async fn a_relay_that_closes_early_is_an_error() {
        let fake = Fake::start("220 ready\r\n", Vec::new()).await;
        let err = send(&fake.config, &mail()).await.unwrap_err();
        assert!(err.contains("closed the connection"), "{err}");
    }
}
