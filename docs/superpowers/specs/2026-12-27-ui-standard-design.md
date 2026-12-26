# Arayüz standardı: tasarım

**Durum:** Onaylandı ("A: Dengeli": kutular 16px, buton ve girişler 12px).
**Uygulama planı:** `docs/superpowers/plans/2026-12-27-ui-standard.md`

## Sorun

Ekranlar arasında kenar çubuğunun genişliği, kutuların köşeleri ve iç boşlukları değişiyor. Nedenleri:

- `--ui-radius: 0.5rem`, Tailwind'in köşe ölçeğini iki katına çıkarıyor: `sm` 8, `md` 12, `lg` 16, `xl` 24, `2xl` 32, `3xl` 48px. Sınıf adı gerçek boyutu anlatmıyor.
- CSS dosyalarında ve `rounded-[...]` sınıflarında elle yazılmış köşe değerleri var.
- `/home`, `Sidebar.vue` ve `HeaderBar.vue` içindeki rota kontrolleri yüzünden farklı görünüyor.
- Yönetim panelinin kenar çubuğu ayrı ve ekrana yapışık.
- `files/[id].vue`, `DetailsWorkspace.vue` içindeki bilgi kartının kopyasını taşıyor; kopya zamanla farklılaşmış.

## Standart

Değerler tek yerde, `app/assets/css/tailwind.css` içinde tanımlanır:

| Token | Değer | Kullanım |
|---|---|---|
| `--radius-panel` | 16px | Kart, panel, tablo, kenar çubuğu, üst çubuk, pencere, menü, bildirim, boş durum |
| `--radius-control` | 12px | Buton, giriş alanı, sekme, menü ve gezinme öğesi, rozet, iç kutu, panel içi medya |
| `--radius-small` | 8px | Onay kutusu, 12px'lik bir şeridin içindeki öğe, dar karttaki küçük resim |
| `--spacing-sidebar` | 256px | Kullanıcı ve yönetim kenar çubuğu |
| `--spacing-control` | 40px; 1100px ve altında ya da dokunmatikte 44px | Buton, giriş, seçim ve sekme yüksekliği |

- **Köşe:** Bu üçü dışında yalnızca tam yuvarlak, köşesiz ve üst öğeden devralınan köşe kullanılır.
- **Kutu:** 1px mevcut çizgi rengi ve mevcut yüzey rengi. Metin yatayda kenardan en az 16px içeride başlar; dikey boşluk en az 16px'tir. Tek satırlık çubuklarda dikey 12px olabilir. Daha geniş mevcut boşluklar kalır. Kural telefonda da geçerlidir.
- **Izgara kartı:** Görsel kenara yakın kalır, metin 16px içeriden başlar.
- **Kenar çubuğu:** Her rotada 256px, 16px köşe, 16px iç boşluk; etkin öğe yumuşak vurgu rengindedir. Yönetim çubuğu aynı ortak sınıfları kullanır.
- **Mobil çekmece:** Kullanıcı ve yönetim için `min(20rem, 100vw - 3rem)`, köşesiz; içindeki çubukta ikinci bir çerçeve olmaz.
- **Kontroller:** Satır ve kart içindeki küçük ikon butonları 32px, diğerleri kontrol yüksekliğindedir. Dokunmatikte 44px'lik dokunma alanı korunur. Sekme ve seçim şeritlerinin dış yüksekliği her ekranda komşu kontrollerle aynıdır; içindeki öğe şeritten 8px kısadır, dokunma alanı ise şeridin 44px'lik yüksekliğinin tamamını kaplar. Metin alanlarının yüksekliği değişmez.
- **Detay sayfaları:** Dosya, klasör ve not aynı çerçeveyi (`DetailsWorkspace`) ve aynı bilgi kartını (`DetailsInfoCard`) kullanır. Dosyaya özgü yeniden adlandırma, tarama, sürüm geçmişi ve görsel düzenleme davranışı korunur.
- **Mobil alt panel:** Yalnızca üst köşeler 16px'tir.
- **Diğer ekranlar:** Giriş, herkese açık paylaşım, dosya isteği, hata sayfası ve çevrimdışı düzenleyici de aynı değerleri kullanır.

## Kalıcı denetim

`maintenance/check-ui-standard.mjs`, standart dışı köşe değerlerini dosya ve satırıyla bildirir ve son adımda `npm run check:style` komutuna eklenir. İstisnalar gerekçesiyle `.code-style-exceptions.json` dosyasına yazılır. Boşluk ve yükseklikler kod incelemesiyle denetlenir.

## Kapsam dışı

Renkler, temalar, yazı tipleri, metinler, çeviri anahtarları, rotalar, API, veri, sayfa aralıkları, azami genişlikler, ızgara sütun sayıları, avatar boyutları ve hap biçimli etiketler değişmez. Yeni bağımlılık eklenmez.
