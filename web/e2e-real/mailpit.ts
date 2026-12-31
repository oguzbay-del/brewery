import { expect, type APIRequestContext } from '@playwright/test';

const mailpitUrl = process.env['E2E_MAILPIT_URL'] ?? 'http://127.0.0.1:8025';

interface MessageList {
  messages: { ID: string }[];
}

/** The sign-in link from the e-mail that compose's Mailpit received for `email`. */
export async function signInLink(request: APIRequestContext, email: string): Promise<string> {
  let link = '';
  await expect
    .poll(
      async () => {
        const list = await request.get(`${mailpitUrl}/api/v1/search`, {
          params: { query: `to:"${email}"` },
        });
        expect(list.ok()).toBe(true);
        const [message] = ((await list.json()) as MessageList).messages;
        if (!message) return '';
        const detail = await request.get(`${mailpitUrl}/api/v1/message/${message.ID}`);
        expect(detail.ok()).toBe(true);
        const { Text } = (await detail.json()) as { Text: string };
        link = /https?:\/\/\S+\/auth\/email\?token=[^\s"'<>]+/.exec(Text)?.[0] ?? '';
        return link;
      },
      { message: `no sign-in e-mail for ${email}`, timeout: 30_000 },
    )
    .not.toBe('');
  return link;
}
