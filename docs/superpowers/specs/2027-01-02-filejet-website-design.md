# FileJet tanıtım sitesi: tasarım

**Durum:** Kararlar verildi.
**Uygulama planı:** `docs/superpowers/plans/2027-01-02-filejet-website.md`

## Amaç

Giriş yapmamış ziyaretçi `/` adresinde FileJet'in ne işe yaradığını görür, hesabı olan girişe gider. Site üç kişiye konuşur: hesap sahibine, kendisine bağlantı gönderilen kişiye ve FileJet'i merak edene. Bugün `/` herkesi `/login` ya da `/home` adresine yolluyor.

## Davranış

- `/` tek sayfadır ve aynı Nuxt projesindedir. Girişli kullanıcı sayfa çizilmeden `/home` adresine yönlenir; sunucuda bu bir 302 yanıtıdır. Giriş yapmamış, oturumu geçersiz ya da süresi dolmuş ziyaretçi siteyi görür.
- Diğer rotalar, giriş, çıkış, `/shared`, `/request`, API ve veritabanı değişmez. Çıkış ve 404 sayfası bugünkü gibi `/login` adresine gider.
- Bütün metin sunucudan gelir ve JavaScript kapalıyken okunur. Etkileşimli örnekler o durumda ilk hâlleriyle durur. Bölüm bağlantıları ve Sign in gerçek `href` taşır.
- Giriş yapmamış ziyaretçide uygulamanın varsayılanı koyu tema ve indigo vurgudur. Site bunu kullanır, ayrı tema seçici eklemez. Renkler token'dan geldiği için açık temada da çalışır.

## Görsel yön

Site, uygulamanın kendisi gibi görünür. Akılda kalan tek öğe canlı paylaşım örneğidir: ziyaretçi bir ayarı değiştirir ve karşı tarafın ne gördüğünü aynı anda izler. Çevresindeki her şey sakindir.

| Konu | Değer |
|---|---|
| Renk | `canvas` zemin, `surface` yalnız örnek kutularda, `divider` çizgi, `foreground` başlık, `content` gövde, `muted` yardımcı metin, `primary` ana düğme, `accent` odak çizgisi |
| Yazı | Inter. H1 `clamp(2rem, 5vw, 3.25rem)`, en çok 52px, satır 1.1. H2 28px, mobilde 24px, satır 1.25. H3 18px. Başlık ağırlığı 600. Gövde 16px, hero paragrafı 17px, satır 1.6 |
| Konteyner | Her bölüm, üst çubuk ve footer: en çok 1120px, kenar boşluğu 24px, 600px ve altında 16px. Her şey aynı sol kenardan başlar |
| Ritim | Bölüm üstü ve altı 72px, 600px ve altında 48px. Bölümler arası 1px `divider`; zemin rengi değişmez |
| Köşe | Örnek kutusu `rounded-panel`, düğme ve giriş `rounded-control`, onay kutusu `rounded-small` |
| İkon | Kurulu Solar seti; yalnız uygulamada da bulunan yerlerde: kilit, dosya, indirme, uyarı, dil |
| Hareket | Mevcut renk geçişleri dışında hareket yok |

Kullanılmaz: gradient, glow, cam efekti, gölgeli kart ızgarası, rozet, başlık üstü etiket, sıra numarası, emoji, metin sonunda ok, tek kelimesi renkli başlık, kaydırınca beliren öğe.

Boşluk kuralı: 900px üstünde hiçbir bölümün yarısı boş kalmaz. Metin satırı en çok 65 karakterdir; kalan alanı örnek, liste ya da ikinci sütun doldurur.

```text
| logo FileJet   Sharing  Receiving files  Files…  Security  Questions   [dil] [Sign in] |
|---------------------------------------------------------------------------------------|
| H1, en çok 2 satır                                                                    |
| paragraf                                                                              |
| [Sign in]  See what FileJet does                                                      |
| hesap notu                                                                            |
| +-- Ayarların -----------------+-- Alıcının gördüğü --------------------------------+ |
| | şifre, süre, indirme sınırı  |  açılış günü; şifre / dosya / kapalı bağlantı      | |
| +-- durum cümlesi, kullanılan indirme ------------------------- Örneği sıfırla -----+ |
|---------------------------------------------------------------------------------------|
| H2 dosya toplama + 3 paragraf   |  bekleyen 3 dosya, Onayla / Reddet                  |
|---------------------------------------------------------------------------------------|
| H2 dosyalar ve notlar                                                                 |
| tam genişlikte klasör listesi                                                         |
| 4 madde, 2 x 2, aralarında çizgi                                                       |
|---------------------------------------------------------------------------------------|
| H2 güvenlik                                                                           |
| gizli alan       |  tarama          |  geçmiş        (çizgiyle ayrılan 3 sütun)         |
|---------------------------------------------------------------------------------------|
| H2 sorular                      |  5 soru, ilki açık, tam sütun                       |
|---------------------------------------------------------------------------------------|
| logo + cümle   |  bölüm bağlantıları, 2 sütun  |  [dil] [Sign in]                      |
```

## Parçalar

### Üst çubuk

Yapışkandır, 64px yüksekliğinde, `canvas` zeminli ve altı çizgilidir. Logo `/` adresine gider. Bölüm bağlantıları 1100px ve altında gizlenir; dil seçici ve Sign in hep kalır. 500px ve altında logonun yanındaki "FileJet" yazısı görsel olarak gizlenir, dil seçicinin sarmalayıcısı 128px olur; böylece 320px genişliğe sığar. İlk odaklanabilir öğe "Skip to content" bağlantısıdır. Bölümlerin `scroll-margin-top` değeri 64px'tir; böylece bölümün üst çizgisi üst çubuğun alt çizgisiyle çakışır.

### Canlı paylaşım örneği

Dosya: `Portfolio_2027.zip`. Uygulama bu türü önizlemez, yalnız indirtir; bu yüzden indirme ekranı gerçeğe uyar. Başlangıç: şifre kapalı, süre 7 gün, sınır 3, bağlantı bugün açılıyor, kullanılan indirme 0.

**Sol: ayarlar** (`ShareBox.vue` ile aynı kontroller ve etiketler)

- Şifre onay kutusu. Açıkken salt okunur örnek şifre `filejet-42` görünür.
- Süre seçimi: Never, 1 day, 7 days, 30 days. Özel tarih örneğe alınmaz.
- İndirme sınırı: 1–1.000.000 arası sayı girişi, boşsa sınırsız; "One download" ve "Unlimited" düğmeleri. Geçersiz değerde gerçek hata metni çıkar, son geçerli sınır geçerli kalır. Yazılan değer alandan çıkınca ya da Enter ile uygulanır.
- Altında uygulamanın sahibine gösterdiği açıklama: normal, sınır doldu ya da süre doldu. İkisi birden olursa sınır metni önce gelir.

**Sağ: alıcı** (`shared/[token].vue` ile aynı ikon, başlık ve metinler)

- "When the link is opened" seçimi: Today, In 2 days, In 8 days, In 31 days. Bu yalnız örneğin kontrolüdür; süre ayarının etkisi alıcıda başka türlü görünmez.
- Öncelik sunucudakiyle aynıdır: süre doldu ya da sınır doldu → kapalı bağlantı; değilse şifre var ve açılmadı → şifre ekranı; değilse dosya.
- Açılış günü süreye eşit ya da büyükse bağlantı kapalıdır.
- Şifre alanı örnek şifreyle dolu gelir. Yanlış değer gerçek hata metnini gösterir. Ayar ya da açılış günü değişince kilit geri gelir; gerçek uygulamada da ayar değişikliği eski izni geçersiz kılar.
- İndirme her basışta bir artar. Sınır dolunca `410`, "Link Unavailable" ve gerçek açıklaması görünür. Ayarlar değişince sayaç sıfırlanmaz; sınırı artırmak bağlantıyı yeniden açar.

Gerçek sayfa indirmeyi açılışta kendisi başlatır ve bu sınırdan düşer; örnekte ziyaretçi düğmeye basar. Örnek bu farkı dosya ekranında, düğmenin altındaki tek satırla söyler. Kalan hakkı gerçek alıcı görmez, bu yüzden sayaç alıcı yarısında değil, alttaki ortak şerittedir.

**Alt şerit:** durum cümlesi, kullanılan indirme ve sıfırlama düğmesi. Cümle ve sayaç tek `aria-live="polite"` `aria-atomic="true"` bölgededir. Basılan düğme ekrandan kalkarsa odak sağ yarının başlığına geçer.

Örnek ağ isteği yapmaz, dosya indirmez, tarayıcıya bir şey kaydetmez. Gerçek `input`, `select`, `button` ve `label` kullanır. 800px ve altında yarılar alt alta gelir, aradaki çizgi yatay olur.

### Dosya toplama

Solda başlık ve üç paragraf, sağda üç satırlık liste: `Logo.svg` (Elif, 48 KB), `Plan.pdf` (Jonas, 1.2 MB), `IMG_2041.jpg` (Mara, 3.4 MB). İkon dosya türüne göredir. Her satırda Approve ve Reject vardır; karar verilince düğmelerin yerini durum alır ve odak o duruma geçer. Bekleyen sayısı `aria-live` ile duyurulur, hepsi bitince sıfırlama düğmesi çıkar. Gerçek uygulama onayda klasör sorar; örnek sormaz, metin bunu söyler.

### Dosyalar, klasörler ve notlar

Uygulamanın liste görünümünde, etkileşimsiz gerçek bir `table`: Name, Type, Size, Modified. Satırlar: `Portfolio` (klasör), `Portfolio_2027.zip` (24 MB), `Moodboard.png` (2.1 MB), `Interview.mp3` (18 MB), `Briefing` (not). 600px ve altında Type ve Modified gizlenir. Tarihler sabittir ve UTC ile biçimlenir; sunucu ve tarayıcı aynı metni üretir. Altında dört madde `dl` olarak 2 x 2 dizilir.

### Gizlilik, sorular ve footer

Güvenlik üç sütundur; başlıklar ve paragraflar sütunlar arasında aynı satırlarda başlar, 800px ve altında alt alta gelir. Sorular `details`/`summary` ile açılır, JavaScript istemez; ilk soru açık gelir. 900px üstünde bölümün başlığı, liste kayarken üst çubuğun altında sabit kalır. Footer'da logo ve cümle, beş bölüm bağlantısı, dil seçici ve Sign in bulunur; hesap notu alt satırdadır. Mobilde gizlenen bölüm bağlantılarına oradan ulaşılır.

## Doğrulanan iddialar

| İddia | Kaynak |
|---|---|
| Ayarlar sonradan değişir, sayaç kalır | `ShareBox.vue`, `server/utils/shareSettings.ts`, `shareLimits.ts` |
| Dosya başına 1 GB; gelen kutusunda 25 MB | `shared/utils/resumableUpload.ts`, `server/utils/inboxValidation.ts` |
| Yükleme, başladıktan sonraki 24 saat içinde sürer | `UPLOAD_LIFETIME` |
| Tarama bitmeden erişim yok | `deploy/antivirus/README.md`: atlama ayarı yok, tarayıcı çalışmazsa erişim kapalı kalır |
| Gizli alan 15 dakikada ya da çıkınca kilitlenir | `hidden-access.client.ts` |
| Dosya ve not sürümleri, çevrimdışı not, geçmiş süzgeçleri | README, `docs/note-version-history.md`, `docs/offline-notes.md`, `docs/activity-history.md` |
| Hesabı ve sınırı yönetici oluşturur | `server/api/admin/users/index.post.ts`; `server/api/auth` altında kayıt yok |

Tarama her kurulumda zorunlu olduğu için metin koşulsuz yazılır, ürün adı verilmez ve hiçbir tarayıcının her şeyi yakalamadığı söylenir. Kayıt çağrısı, fiyat, "ücretsiz", yorum, kullanıcı sayısı, GitHub bağlantısı ve lisans iddiası yazılmaz.

## SEO

- `title` ve `description` seçili dildedir; `og:title` ve `og:description` aynıdır. `og:type` `website`, `og:site_name` `FileJet`, `og:url` ve canonical istek kökeni + `/`.
- `og:image` istek kökeni + `/images/filejetlogo.png`, 1672 x 941; `twitter:card` `summary`.
- Dil çerezle seçilir ve adres değişmez, bu yüzden `hreflang` eklenmez. `robots.txt` değişmez.

## Metinler

İngilizce kaynak metindir ve `messageKey` ile kataloğa girer. Yeni Türkçe metin "sen" der. Mevcut anahtarlar katalogdaki hâliyle kalır: örnekteki uygulama metinleri bu yüzden "siz" kullanır; değiştirmek uygulamayı da değiştirirdi. Türkçede katalogla aynı sözcükler geçerlidir: şifre, bağlantı, indirme sınırı. Almanca, katalogdaki gibi "Sie" kullanır. Dosya adları, kişi adları ve `FileJet` çevrilmez.

### Sayfa başlığı ve açıklaması

| English | Türkçe | Deutsch |
|---|---|---|
| FileJet: share files, receive files, keep notes | FileJet: dosya paylaş, dosya topla, not tut | FileJet: Dateien teilen, Dateien empfangen, Notizen führen |
| Share files with a password, an end date or a download limit, collect files from people without an account, and keep your files and notes in one place. | Dosyalarını şifre, bitiş tarihi veya indirme sınırıyla paylaş, hesabı olmayanlardan dosya topla, dosyalarını ve notlarını tek yerde tut. | Teilen Sie Dateien mit Passwort, Ablaufdatum oder Download-Limit, sammeln Sie Dateien von Personen ohne Konto und bewahren Sie Dateien und Notizen an einem Ort auf. |

### Üst çubuk, hero ve footer

| English | Türkçe | Deutsch |
|---|---|---|
| Skip to content | İçeriğe geç | Zum Inhalt springen |
| Page sections | Sayfa bölümleri | Seitenabschnitte |
| Footer links | Alt bölüm bağlantıları | Links in der Fußzeile |
| Sharing | Paylaşım | Teilen |
| Receiving files | Dosya toplama | Dateien empfangen |
| Files and notes | Dosyalar ve notlar | Dateien und Notizen |
| Security | Güvenlik | Sicherheit |
| Questions | Sorular | Fragen |
| Sign in | Giriş yap | Anmelden |
| Share files without losing control of them | Dosyanı paylaş, kontrol sende kalsın | Dateien teilen und die Kontrolle behalten |
| FileJet keeps your files, folders and notes in one place. Share any of them with a link, and change the password, end date or download limit whenever you need to. | FileJet dosyalarını, klasörlerini ve notlarını tek yerde tutar. İstediğini bağlantıyla paylaş; şifreyi, bitiş tarihini ve indirme sınırını istediğin zaman değiştir. | FileJet bewahrt Ihre Dateien, Ordner und Notizen an einem Ort auf. Teilen Sie sie per Link und ändern Sie Passwort, Ablaufdatum oder Download-Limit, wann immer Sie möchten. |
| See what FileJet does | FileJet neler yapabiliyor? | Funktionen ansehen |
| Accounts are created by an administrator. There is no public sign-up. | Hesapları yönetici açar. Herkese açık kayıt yok. | Konten werden von einem Administrator angelegt. Eine öffentliche Registrierung gibt es nicht. |
| A place to store, share and receive files, and to keep notes. | Dosya saklamak, paylaşmak, toplamak ve not tutmak için bir yer. | Ein Ort, um Dateien zu speichern, zu teilen und zu empfangen und Notizen zu führen. |

### Canlı paylaşım örneği

| English | Türkçe | Deutsch |
|---|---|---|
| Try a share link | Bir paylaşım bağlantısını dene | Einen Freigabelink ausprobieren |
| This is an example. No file is uploaded. | Bu bir örnek. Hiçbir dosya yüklenmez. | Dies ist ein Beispiel. Es wird keine Datei hochgeladen. |
| What you set | Senin ayarların | Ihre Einstellungen |
| What the recipient sees | Alıcının gördüğü | Was der Empfänger sieht |
| When the link is opened | Bağlantının açıldığı gün | Wann der Link geöffnet wird |
| Today | Bugün | Heute |
| In 2 days | 2 gün sonra | In 2 Tagen |
| In 8 days | 8 gün sonra | In 8 Tagen |
| In 31 days | 31 gün sonra | In 31 Tagen |
| The recipient can download the file. | Alıcı dosyayı indirebilir. | Der Empfänger kann die Datei herunterladen. |
| The recipient has to enter the password first. | Alıcının önce şifreyi girmesi gerekir. | Der Empfänger muss zuerst das Passwort eingeben. |
| The link no longer opens for the recipient. | Bağlantı artık alıcıda açılmaz. | Der Link lässt sich für den Empfänger nicht mehr öffnen. |
| Downloads used: {p0} | Kullanılan indirme: {p0} | Genutzte Downloads: {p0} |
| Downloads used: {p0} of {p1} | Kullanılan indirme: {p0} / {p1} | Genutzte Downloads: {p0} von {p1} |
| In FileJet, this download starts by itself when the recipient gets here, and it counts toward the limit. Here you start it yourself. | FileJet’te alıcı bu ekrana gelince indirme kendiliğinden başlar ve sınırdan düşer. Burada sen başlatırsın. | In FileJet startet der Download von selbst, sobald der Empfänger hier ankommt, und zählt zum Limit. Hier starten Sie ihn selbst. |
| Reset example | Örneği sıfırla | Beispiel zurücksetzen |

Katalogdan: `Password protection`, `Link password`, `Link expiration`, `Never`, `1 day`, `7 days`, `30 days`, `Download limit`, `Unlimited`, `One download`, `Download limit must be between 1 and 1,000,000.`, `Share this link to give access to this item.`, `Download limit reached. Increase or remove the limit to reopen this link.`, `This link has expired.`, `Password Protected`, `This file is protected by a password.`, `Password`, `Unlock File`, `Incorrect password. Please try again.`, `Download File`, `Download started`, `Link Unavailable`, `This link may be invalid or no longer available. Ask the sender for a new link.`

### Dosya toplama

| English | Türkçe | Deutsch |
|---|---|---|
| Receive files from people without an account | Hesabı olmayanlardan dosya al | Dateien von Personen ohne Konto empfangen |
| Create an inbox and send its link. People add their files and can leave a name and a note. They cannot see anything else in your account. | Bir gelen kutusu aç, bağlantısını gönder. Karşı taraf dosyalarını ekler, isterse adını ve bir not yazar. Hesabındaki başka hiçbir şeyi göremez. | Erstellen Sie einen Posteingang und verschicken Sie den Link. Andere fügen ihre Dateien hinzu und können Namen und Notiz hinterlassen. Sonst sehen sie nichts in Ihrem Konto. |
| Each file waits until you review it. Approve it and it goes to the folder you choose. Reject it and it is deleted. | Her dosya sen inceleyene kadar bekler. Onaylarsan seçtiğin klasöre gider, reddedersen silinir. | Jede Datei wartet, bis Sie sie geprüft haben. Genehmigte Dateien kommen in den gewählten Ordner, abgelehnte werden gelöscht. |
| You set the size per file, the number of files and the end date. | Dosya başına boyutu, dosya sayısını ve bitiş tarihini sen belirlersin. | Sie legen die Größe pro Datei, die Anzahl der Dateien und das Enddatum fest. |
| Try it: review these three files. | Dene: bu üç dosyayı incele. | Probieren Sie es aus: Prüfen Sie diese drei Dateien. |
| Approve {p0} | Onayla: {p0} | {p0} genehmigen |
| Reject {p0} | Reddet: {p0} | {p0} ablehnen |
| Waiting for review: {p0} | İnceleme bekleyen: {p0} | Warten auf Prüfung: {p0} |

Katalogdan: `Pending`, `Approved`, `Rejected`, `Approve`, `Reject`

### Dosyalar, klasörler ve notlar

| English | Türkçe | Deutsch |
|---|---|---|
| Files, folders and notes in one place | Dosyalar, klasörler ve notlar bir arada | Dateien, Ordner und Notizen an einem Ort |
| Example folder | Örnek klasör | Beispielordner |
| Uploads continue | Yükleme devam eder | Uploads laufen weiter |
| A short interruption does not restart the upload. If it stops or you close the page, choose the same file and destination in the same browser within 24 hours of starting it, and it continues where it left off. | Kısa bir kesintide yükleme baştan başlamaz. Durursa veya sayfayı kapatırsan, başlattıktan sonraki 24 saat içinde aynı tarayıcıda aynı dosyayı ve hedefi seç; kaldığı yerden devam eder. | Eine kurze Unterbrechung startet den Upload nicht neu. Wenn er stoppt oder Sie die Seite schließen, wählen Sie innerhalb von 24 Stunden nach dem Start im selben Browser dieselbe Datei und dasselbe Ziel. Der Upload wird dann fortgesetzt. |
| Earlier versions | Önceki sürümler | Frühere Versionen |
| Recent versions of a file or note stay in its history. Open one and restore it when you need it. | Bir dosyanın veya notun son sürümleri geçmişinde saklanır. Gerektiğinde eskisini geri yükle. | Die letzten Versionen einer Datei oder Notiz bleiben in ihrem Verlauf. Bei Bedarf stellen Sie eine davon wieder her. |
| Notes without a connection | İnternetsiz not | Notizen ohne Verbindung |
| Prepare a note for offline use, edit it without a connection, and sync it when you are back online. | Notu çevrimdışı kullanıma hazırla, internet yokken düzenle, bağlanınca eşitle. | Bereiten Sie eine Notiz für die Offline-Nutzung vor, bearbeiten Sie sie ohne Verbindung und synchronisieren Sie sie später. |
| Finding and restoring | Bulma ve geri alma | Finden und wiederherstellen |
| Mark favorites, add tags and search. Deleted items go to Trash, where you can restore them. | Favorilere ekle, etiketle, ara. Sildiklerin çöp kutusuna gider, oradan geri alabilirsin. | Markieren Sie Favoriten, vergeben Sie Tags und suchen Sie. Gelöschtes landet im Papierkorb und lässt sich dort wiederherstellen. |

Katalogdan: `Name`, `Type`, `Size`, `Modified`, `Folder`, `Note`

### Gizlilik ve güvenlik

| English | Türkçe | Deutsch |
|---|---|---|
| Privacy and security | Gizlilik ve güvenlik | Privatsphäre und Sicherheit |
| A separate password for hidden items | Gizli öğeler için ayrı şifre | Eigenes Passwort für ausgeblendete Elemente |
| Hidden items leave your regular lists and their share links stop working. Hidden opens with its own password and locks again after 15 minutes or when you leave. | Gizlediğin öğeler normal listelerden çıkar, paylaşım bağlantıları da çalışmaz. Gizli alan kendi şifresiyle açılır; 15 dakika sonra veya sen çıkınca yeniden kilitlenir. | Ausgeblendete Elemente verschwinden aus den normalen Listen und ihre Freigabelinks funktionieren nicht. Der Bereich hat ein eigenes Passwort und sperrt sich nach 15 Minuten oder beim Verlassen wieder. |
| Files are scanned for malware | Dosyalar zararlı yazılıma karşı taranır | Dateien werden auf Schadsoftware geprüft |
| A file cannot be opened or downloaded until its scan succeeds. If a threat is found, the file is quarantined. No scanner catches everything. | Tarama başarıyla bitmeden dosya açılmaz ve indirilmez. Tehdit bulunursa dosya karantinaya alınır. Hiçbir tarayıcı her şeyi yakalayamaz. | Eine Datei lässt sich erst nach erfolgreicher Prüfung öffnen oder herunterladen. Wird eine Bedrohung gefunden, kommt sie in Quarantäne. Kein Scanner erkennt alles. |
| A history of changes | Değişikliklerin geçmişi | Ein Verlauf der Änderungen |
| Activity history shows uploads, moves, shares and deletions in your account. Filter it by type, action or date. | Etkinlik geçmişi hesabındaki yüklemeleri, taşımaları, paylaşımları ve silmeleri gösterir. Türe, işleme veya tarihe göre süz. | Der Aktivitätsverlauf zeigt Uploads, Verschiebungen, Freigaben und Löschungen in Ihrem Konto. Filtern Sie nach Typ, Aktion oder Datum. |

### Sorular

| English | Türkçe | Deutsch |
|---|---|---|
| How do I get an account? | Nasıl hesap alırım? | Wie bekomme ich ein Konto? |
| Ask the person who runs this FileJet. An administrator creates your account and sets your storage limit. | Bu FileJet’i yöneten kişiye sor. Hesabını ve depolama sınırını yönetici oluşturur. | Fragen Sie die Person, die dieses FileJet betreibt. Ein Administrator legt Ihr Konto an und bestimmt Ihr Speicherlimit. |
| Does someone opening my link need an account? | Bağlantımı açan kişinin hesabı olmalı mı? | Braucht jemand ein Konto, um meinen Link zu öffnen? |
| No. Anyone with the link can open it. If you set a password, they need that too. | Hayır. Bağlantıyı bilen herkes açabilir. Şifre koyduysan şifreyi de bilmesi gerekir. | Nein. Jeder mit dem Link kann ihn öffnen. Haben Sie ein Passwort festgelegt, wird auch dieses benötigt. |
| What happens if an upload is interrupted? | Yükleme yarıda kesilirse ne olur? | Was passiert, wenn ein Upload unterbrochen wird? |
| It continues from the last saved part. If it stops or the page is reloaded, choose the same file and destination in the same browser within 24 hours of starting the upload. | Kaydedilen son parçadan devam eder. Yükleme durursa veya sayfa yenilenirse, başlattıktan sonraki 24 saat içinde aynı tarayıcıda aynı dosyayı ve hedefi seç. | Er wird ab dem letzten gespeicherten Teil fortgesetzt. Wenn er stoppt oder die Seite neu geladen wird, wählen Sie innerhalb von 24 Stunden nach dem Start des Uploads im selben Browser dieselbe Datei und dasselbe Ziel. |
| How large can a file be? | Dosya ne kadar büyük olabilir? | Wie groß darf eine Datei sein? |
| Up to 1 GB per file in your own account, within your storage limit. Files sent to an inbox can be up to 25 MB each, or less if the owner sets a lower limit. | Kendi hesabında dosya başına en fazla 1 GB, depolama sınırın yettiği kadar. Gelen kutusuna gönderilen dosyalar en fazla 25 MB olabilir; kutunun sahibi daha düşük bir sınır koyabilir. | Im eigenen Konto bis zu 1 GB pro Datei, soweit Ihr Speicherlimit reicht. Dateien an einen Posteingang dürfen je bis zu 25 MB groß sein, oder weniger, wenn der Besitzer ein niedrigeres Limit festlegt. |
| Which languages are available? | Hangi diller var? | Welche Sprachen gibt es? |
| English, Turkish and German. You can change the language at the top of this page. FileJet keeps your choice after you sign in. | İngilizce, Türkçe ve Almanca. Dili bu sayfanın üstünden değiştirebilirsin. Giriş yaptıktan sonra da seçimin geçerli kalır. | Englisch, Türkisch und Deutsch. Die Sprache lässt sich oben auf dieser Seite ändern. Ihre Auswahl bleibt nach der Anmeldung erhalten. |

## Kapsam dışı

Kayıt, şifre sıfırlama, iletişim formu, çerez bildirimi, analitik, ek sayfa, tema seçici, yeni görsel dosya ve yeni bağımlılık yoktur. Giriş sayfasının görünen "Login" başlığı değişmez; sayfa yalnız `Login · FileJet` sekme başlığını alır.
