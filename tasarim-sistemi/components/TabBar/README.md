# TabBar

iPhone'un alt sekme çubuğu; uygulamanın kök ekranları arasında geçiş.

- En fazla 5 sekme. Sekmeler sabit: Ana sayfa, Tarifler, Partiler, Fıçılar, Ayarlar; kapalı modülün sekmesi gizlenir (Ev modunda Fıçılar yoktur).
- İşletmede Saha rolü: Tara, Bugün, Fıçılar, Bildirimler.
- Seçili sekme `tint` (ikon + etiket), diğerleri `label2`. Etiket 10 px (`t-caption-2` boyutu).
- Seçili sekmeye ikinci dokunuş o sekmenin köküne döner; her sekme kendi yerini hatırlar.
- iPad ve web'de sekme çubuğu yerine kenar çubuğu kullanılır.
- Uygulamada sistem bileşeni (SwiftUI `TabView`) kullanılır; iOS 26'da cam görünüm sistemden gelir.

Kullanan sağlar: sekmeler (ikon, etiket), seçili sekme.