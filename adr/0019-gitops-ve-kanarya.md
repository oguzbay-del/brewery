# ADR-0019: GitOps aracı ve kanarya dağıtımı

**Durum:** Kabul edildi (2026-12-04, owner, #917 yorumu) · **Tarih:** 6 Aralık 2026 · **Karar:** Oğuz (#917, 04.12.2026) · **Uygulayan:** Claude · **İş:** #917 (WP-06)

## Bağlam

`altyapi/k8s` yalnız Kustomize taban ve overlay'leri içerir. `overlays/canli` görüntü yer tutucularıyla çalışır; CI görüntü etiketlerini `kustomize edit set image` ile yazar. Küme durumunu Git'ten çekecek bir denetleyici yoktur. Kanarya dağıtımı da yoktur.

Yeni küme bileşenleri maliyet getirir. Bu yüzden owner onayı gerekir (`belgeler/ANA-IS-PAKETLERI.md` §3, WP-06 notu).

## Karar

1. **GitOps aracı: Flux.** Yalnız denetleyiciler çalışır; web arayüzü ve ek veritabanı yoktur. Mevcut Kustomize taban ve overlay'leri doğrudan uygular. Argo CD'ye göre daha az küme belleği kullanır. Projenin arayüze ihtiyacı yoktur.
2. **Kanarya yöntemi: Gateway API ağırlıklı `HTTPRoute`.** ADR-0009'daki giriş standardıdır. İlk sürümde ağırlık değişikliği Git'te elle yapılır. Otomatik terfi gerekirse Flagger ayrıca değerlendirilir; şimdi eklenmez.
3. **İlk teslimat: yalnız test overlay'i.** `overlays/canli` ilk kanarya sürümünden önce dokunulmaz; test overlay'i bir sürüm boyunca çalışmadan canlıya geçilmez.
4. **Canlıya dağıtım owner onayı olmadan yapılmaz.**

## Kapsam sınırı

Bu ADR bir karar kaydıdır; kod içermez. Uygulama işi ayrı bir issue ile açılır ve şunları kapsar:
- Flux kurulumunun test kümesine eklenmesi (yaklaşık dört küçük pod).
- Test overlay'i için kaynak tanımı ve `kustomize` çıktısının Flux tarafından doğrulanması.
- Ağırlıklı `HTTPRoute` şablonu ve ağırlığın Git'te değiştirilme yolu.

## Sonuçlar

- Küme durumu Git'ten okunur; elle `kubectl apply` yolu yalnız acil durum içindir ve sonra Git'e yansıtılır.
- Yeni denetleyiciler küme kaynaklarını ve bakım yükünü artırır.
- Kanarya ağırlığı Git'te olduğu için her artış bir commit ve inceleme gerektirir.
- Flagger veya başka bir terfi denetleyicisi bu karar kapsamında değildir.
