# FileJetV2 kodlama standardı

Temel ilke: **Okunabilirlik > Kısalık.** Mevcut mimariyi, özellikleri ve davranışları koru.

## Çalışma dizini ve kapsam

- Güncel proje `C:\Users\seyhu\OneDrive\Masaüstü\full-stack\nuxt\fileJetV2` dizinindedir. Çalışmadan önce çalışma dizinini ve Git kökünü doğrula. Eski `C:\fileJetV2` projesinde çalışma veya oradan kaynak kopyalama.
- `git status` ve `git diff` ile mevcut değişiklikleri belirle; kullanıcı değişikliklerini silme veya geri alma.
- Pages, components, composables, middleware, plugins, utils, server API/utils/plugins, shared, styles, public offline kaynakları, maintenance, deploy, test ve config dosyalarını incele. Admin, Activity History, Inbox, Public File Request ve Resumable Upload kaynakları da kapsamdadır.
- Envanteri fiziksel dosya ağacından oluştur; Git'in takip etmediği ve ignore ettiği elle yazılmış kaynakları atlama. Dinamik route dosyalarını LiteralPath veya dosya envanteri üzerinden aç.
- Generated Prisma/katalog dosyalarını, migration ve lock dosyalarını, veritabanı şemasını, bağımlılıkları, build çıktılarını, gizli ortam dosyalarını ve kullanıcı storage içeriğini elle düzenleme. Lock dosyalarını açık dosya adlarıyla tanı; `unlock.post.ts` gibi kaynakları eleme.
- Her kaynak için incelendi/düzenlendi, incelendi/zaten uygun veya kapsam dışı/gerekçe kaydı tut. Uygun dosyaları gereksiz yere değiştirme.

## TypeScript ve JavaScript

- 4 boşluk girinti, noktalı virgülsüz yazım ve ağırlıklı tek tırnak kullan.
- Her değişkeni ayrı declaration ile tanımla. Destructuring kullanılabilir.
- Anlaşılır isimler ve anlamlı ara değişkenler kullan. Karmaşık ternary ifadelerini açık koşullara dönüştür; uygun yerde early return kullan.
- Fonksiyon, callback, computed, koşul, döngü ve try/catch gövdelerini parantezli, çok satırlı yaz. Bir satırda işlemleri sıkıştırma.
- Return nesnelerini, Prisma sorgularını ve uzun nesne/tip tanımlarını okunabilir satırlara ayır.
- Gereksiz type assertion ve non-null assertion kullanma; mevcut kontrollerle daraltmayı tercih et. Davranışı değiştiren yeni doğrulamalar ekleme.
- Import, state, computed, fonksiyon, watcher ve lifecycle bloklarını mantıksal grupla; başlatma ve çalışma sırasını koru.
- Gereksiz yorum, abstraction, component, composable veya bağımlılık ekleme.

## Backend ve Nuxt

- Authentication, authorization, rate limiting, validation, sorgu ve response aşamalarını anlaşılır biçimde ayır.
- Uygun uygulama importlarında `~/` ve `~~/` alias'larını kullan. Bağımsız Node kaynaklarında mevcut relative/`#shared` çözümlemesini koru.
- Hata mesajlarını/çeviri descriptor'larını, HTTP kodlarını, API response yapılarını ve çağrı sırasını koru.
- Admin yetkileri, sahiplik/hidden access kontrolleri, paylaşım/parola izinleri, CSRF/origin ve güvenlik başlıkları korunmalıdır.
- Transaction sınırları, storage muhasebesi, quarantine/scan, chunk doğrulaması, resumable upload lease/cleanup, file request limitleri, inbox review ve activity kayıtlarını koru.
- Bakım, kullanıcı yetkisi değiştirme, storage recovery ve gerçek veritabanına yazan işlemleri refactor doğrulaması olarak çalıştırma.

## Vue, Tailwind ve CSS

- Mevcut template/script setup yapısı, props/emits/events, reactivity, lifecycle, accessibility, klavye/odak yönetimi ve offline davranışı koru.
- Elementleri ve uzun attribute/class listelerini okunabilir satırlara böl. Karmaşık template hesaplarını mevcut modüldeki isimli computed/fonksiyonlara taşı.
- `pre`/`textarea` içeriğini ve anlamlı inline metin boşluklarını koru; gerekli inline istisnaları açıkça kaydet. Formatter elementleri sıkıştırırsa çok satırlı biçimi sonradan koru.
- Class sırasını tutarlı tut. Tekrarları/etkisiz utility'leri ve özel CSS'i ancak kullanım ve tam eşdeğerlik doğrulanınca kaldır.
- Arbitrary değerleri yalnızca birebir standart eşdeğeri varsa değiştir. Renk, ölçü, spacing, animasyon, responsive sınır, tema/dark mode ve tasarımı koru.
- Köşeler: kart, panel, pencere ve menüde `rounded-panel` (16px); buton, giriş, rozet ve iç kutuda `rounded-control` (12px); onay kutusu, şerit içi öğe ve küçük resimde `rounded-small` (8px). `npm run check:style` başka köşe değerlerini reddeder.
- Kutu metni kenardan en az 16px içeride başlar; tek satırlık çubukta dikey boşluk 12px olabilir. Kenar çubuğu `sidebar` (256px), buton, giriş ve sekme `control` (40px; 1100px ve altında ya da dokunmatikte 44px) ölçüsünü kullanır.
- Sekme ve seçim şeritleri `control-track` ile `control-track-item` kullanır. Şerit her ekranda komşu kontrollerle aynı yüksekliktedir; öğelerin arasında en az 2px boşluk bırak ve öğeleri kırpma, dokunma alanı şeridi kaplar.
- Ortak fontlar için mevcut global sistemi kullan; monospace/özel fontları koru.
- Localization anahtarları, çeviri metinleri, interpolation ve çoğul yapıları korunmalıdır. Generated katalogları elle değiştirme.

## Doğrulama

- Başlangıç ve son durumda mevcut test, typecheck ve build komutlarını çalıştır; başlangıçtan kalan hata/uyarıları ayır.
- Projede olmayan test/lint komutunu başarılı göstermeme. Eklenen kontroller gerçek davranışı sınamalı; stil kontrolü testlerin yerine geçmez.
- Sadece formatter ile yetinme: yapısal okunabilirliği elle incele, gerçek dosyaları tekrar tara ve Git diff'i doğrula.
- Nuxt prebuild/pretypecheck adımlarının ürettiği locale katalogları normal build çıktılarıdır; elle düzenlenmez.
- `npm run check:style` ile proje kaynaklarını tara. Template istisnalarını yalnızca görüntülenen metin boşluğunu korumak gerektiğinde `.code-style-exceptions.json` dosyasına gerekçesiyle ekle.
- Offline editörün herkese açık kabuk dosyaları değiştiğinde service worker önbellek sürümünü artır.
- Yeni oluşan hataları düzelt; son raporda kapsam, değişiklikler, doğrulamalar ve tamamlanamayan kontrolleri açıkla. Envanter ve son tarama tamamlanmadan eksiksiz refactor iddiasında bulunma.
