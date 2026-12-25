# Refactoring audit reports

Each audit writes one independent report in this directory. Product code is not changed by an audit task.

## Sonuç (commit a9fff8b)

Kaptan (Qwen4-35B) aday bulgu üretti; Claude her adayı koddan doğruladı. Test koşulmadı. Kapsam raporların başında.

| Rapor | Issue | Aday | Doğru | Düşük değer | Yanlış / kanıtsız |
| --- | --- | ---: | ---: | ---: | ---: |
| [01-backend](01-backend.md) | #2117 | 31 | 6 | 17 | 8 |
| [02-engine](02-engine.md) | #2118 | 28 | 10 | 10 | 8 |
| [03-database](03-database.md) | #2119 | 24 | 0 | 10 | 14 |
| 04-security (özel, depoda değil) | #2120 | 28 | 4 | 10 | 14 |
| [05-web](05-web.md) | #2121 | 35 | 7 | 19 | 9 |
| [06-ios](06-ios.md) | #2122 | 36 | 10 | 19 | 7 |
| [07-api](07-api.md) | #2123 | 14 | 3 | 8 | 3 |
| [08-tests](08-tests.md) | #2124 | 32 | 10 | 13 | 9 |
| [09-infrastructure](09-infrastructure.md) | #2125 | 48 | 22 | 15 | 11 |
| [10-architecture](10-architecture.md) | #2126 | 9 | 4 | 3 | 2 |
| **Toplam** | | **285** | **76** | **124** | **85** |

Claude'un doğrulama sırasında bulduğu ek maddeler bu sayılara dahil değildir.
