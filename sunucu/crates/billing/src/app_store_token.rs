//! Signer of the App Store Server API bearer token.
//!
//! This module signs only the ES256 JWT. The HTTP client is separate.

use std::fmt;

use base64::engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD};
use base64::Engine as _;
use ring::rand::SystemRandom;
use ring::signature::{ECDSA_P256_SHA256_FIXED_SIGNING, EcdsaKeyPair};

/// Signs the bearer token of the App Store Server API.
pub struct TokenSigner {
    key: EcdsaKeyPair,
    key_id: String,
    issuer_id: String,
    bundle_id: String,
}

impl fmt::Debug for TokenSigner {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("TokenSigner")
            .field("key_id", &self.key_id)
            .field("issuer_id", &self.issuer_id)
            .field("bundle_id", &self.bundle_id)
            .finish_non_exhaustive()
    }
}

impl TokenSigner {
    /// Builds a signer from the PKCS#8 PEM of the App Store key.
    ///
    /// `pem` may contain literal `\n` sequences and white space. The error text never contains
    /// the key.
    ///
    /// # Errors
    /// A fixed message when the PEM is not a valid P-256 PKCS#8 private key.
    pub fn from_pem(pem: &str, key_id: &str, issuer_id: &str, bundle_id: &str) -> Result<Self, String> {
        let normalized = pem.replace("\\n", "\n");
        let mut encoded = String::with_capacity(normalized.len());
        for line in normalized.lines() {
            let line = line.trim();
            if line.starts_with("-----BEGIN") || line.starts_with("-----END") {
                continue;
            }
            encoded.extend(line.chars().filter(|c| !c.is_whitespace()));
        }

        let pkcs8 = STANDARD
            .decode(encoded.as_bytes())
            .map_err(|_| "invalid App Store key PEM: base64 decode failed".to_owned())?;
        let rng = SystemRandom::new()
            .map_err(|_| "failed to initialize random number generator".to_owned())?;
        let key = EcdsaKeyPair::from_pkcs8(&ECDSA_P256_SHA256_FIXED_SIGNING, &pkcs8, &rng)
            .map_err(|_| "invalid App Store key PEM: P-256 PKCS#8 key rejected".to_owned())?;

        Ok(Self {
            key,
            key_id: key_id.to_owned(),
            issuer_id: issuer_id.to_owned(),
            bundle_id: bundle_id.to_owned(),
        })
    }

    /// Signs a new App Store Server API token. The token is valid for 20 minutes from
    /// `now_unix`.
    ///
    /// # Errors
    /// A fixed message when signing fails.
    pub fn token(&self, now_unix: i64) -> Result<String, String> {
        let header = serde_json::json!({
            "alg": "ES256",
            "kid": self.key_id.as_str(),
            "typ": "JWT",
        });
        let claims = serde_json::json!({
            "iss": self.issuer_id.as_str(),
            "iat": now_unix,
            "exp": now_unix.saturating_add(1200),
            "aud": "appstoreconnect-v1",
            "bid": self.bundle_id.as_str(),
        });

        let signing_input = format!(
            "{}.{}",
            URL_SAFE_NO_PAD.encode(header.to_string().as_bytes()),
            URL_SAFE_NO_PAD.encode(claims.to_string().as_bytes()),
        );
        let rng = SystemRandom::new()
            .map_err(|_| "failed to initialize random number generator".to_owned())?;
        let signature = self
            .key
            .sign(&rng, signing_input.as_bytes())
            .map_err(|_| "failed to sign App Store token".to_owned())?;
        let encoded_signature = URL_SAFE_NO_PAD.encode(signature.as_ref());

        Ok(format!("{signing_input}.{encoded_signature}"))
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use base64::engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD};
    use base64::Engine as _;
    use ring::rand::SystemRandom;
    use ring::signature::{
        ECDSA_P256_SHA256_FIXED, ECDSA_P256_SHA256_FIXED_SIGNING, EcdsaKeyPair, UnparsedPublicKey,
    };
    use serde_json::Value;

    use super::TokenSigner;

    fn test_pem() -> (String, Vec<u8>) {
        let rng = SystemRandom::new().unwrap();
        let pkcs8 = EcdsaKeyPair::generate_pkcs8(&ECDSA_P256_SHA256_FIXED_SIGNING, &rng).unwrap();
        let key = EcdsaKeyPair::from_pkcs8(&ECDSA_P256_SHA256_FIXED_SIGNING, pkcs8.as_ref(), &rng)
            .unwrap();
        let public = key.public_key().as_ref().to_vec();
        let encoded = STANDARD.encode(pkcs8.as_ref());
        let pem = format!("-----BEGIN PRIVATE KEY-----\n{encoded}\n-----END PRIVATE KEY-----");
        (pem, public)
    }

    #[test]
    fn token_has_header_claims_and_valid_signature() {
        let (pem, public) = test_pem();
        let signer = TokenSigner::from_pem(&pem, "kid-1", "issuer-1", "com.example.app").unwrap();
        let token = signer.token(1_700_000_000).unwrap();
        let parts: Vec<&str> = token.split('.').collect();
        assert_eq!(parts.len(), 3);

        let header_json = URL_SAFE_NO_PAD.decode(parts[0]).unwrap();
        let header: Value = serde_json::from_slice(&header_json).unwrap();
        assert_eq!(header["alg"].as_str(), Some("ES256"));
        assert_eq!(header["kid"].as_str(), Some("kid-1"));
        assert_eq!(header["typ"].as_str(), Some("JWT"));

        let claims_json = URL_SAFE_NO_PAD.decode(parts[1]).unwrap();
        let claims: Value = serde_json::from_slice(&claims_json).unwrap();
        assert_eq!(claims["iss"].as_str(), Some("issuer-1"));
        assert_eq!(claims["iat"].as_i64(), Some(1_700_000_000));
        assert_eq!(claims["exp"].as_i64(), Some(1_700_001_200));
        assert_eq!(claims["aud"].as_str(), Some("appstoreconnect-v1"));
        assert_eq!(claims["bid"].as_str(), Some("com.example.app"));

        let signing_input = format!("{}.{}", parts[0], parts[1]);
        let sig = URL_SAFE_NO_PAD.decode(parts[2]).unwrap();
        let verifier = UnparsedPublicKey::new(&ECDSA_P256_SHA256_FIXED, &public);
        verifier.verify(signing_input.as_bytes(), &sig).unwrap();
    }

    #[test]
    fn accepts_escaped_newlines() {
        let (pem, _) = test_pem();
        let escaped = pem.replace('\n', "\\n");
        let signer = TokenSigner::from_pem(&escaped, "kid", "issuer", "bundle").unwrap();
        assert!(signer.token(1_700_000_000).is_ok());
    }

    #[test]
    fn refuses_bad_pem() {
        assert!(TokenSigner::from_pem("", "kid", "issuer", "bundle").is_err());
        let pem = "-----BEGIN PRIVATE KEY-----\nnot base64!\n-----END PRIVATE KEY-----";
        assert!(TokenSigner::from_pem(pem, "kid", "issuer", "bundle").is_err());
    }

    #[test]
    fn debug_hides_key() {
        let (pem, _) = test_pem();
        let signer = TokenSigner::from_pem(&pem, "kid", "issuer", "bundle").unwrap();
        let debug = format!("{signer:?}");
        assert!(debug.contains("TokenSigner"));
        assert!(!debug.contains("PRIVATE KEY"));
        let body = pem
            .lines()
            .find(|line| !line.starts_with("-----"))
            .unwrap()
            .trim();
        assert!(!debug.contains(body));
    }
}
