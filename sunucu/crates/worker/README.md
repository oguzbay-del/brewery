# worker

Arka plan işleri: `GET /healthz`, temiz kapanma ve outbox -> NATS JetStream aktarıcısı (T2.15; `events` crate'i). Tüketiciler `background.rs`'e kaydolur.
Port `PORT` ortam değişkeninden (varsayılan 8081). Hesap koduna dokunmaz; veritabanına `app_worker` rolüyle erişir (`DATABASE_URL`, `NATS_URL`).
App Store aboneliğinin yeniden doğrulanması (`app_store.rs`): `APPLE_IAP_KEY_PEM`, `APPLE_IAP_KEY_ID`, `APPLE_IAP_ISSUER_ID` ve api ile aynı `APPLE_BUNDLE_ID`, `APPLE_ENVIRONMENT`, `APPLE_PRODUCT_IDS`, `APPLE_PRODUCT_PLANS`. Biri eksikse istemci kurulmaz.
Test: `cargo test -p worker` (`sunucu/` içinde).
