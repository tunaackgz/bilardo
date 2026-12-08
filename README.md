# Bilardo Salonu — 8 Top

Tarayıcıda çalışan, gerçekçi fizik simülasyonlu 3B 8-top bilardo oyunu. Modern salon: mat antrasit kasa + alüminyum şerit, ceviz etek, LED alt aydınlatma, tavana gömülü LED panel (masanın üstünde görüşü kapatan lamba yok). Çuha rengi menüden seçilir (mavi, yeşil, gri, bordo). Kurulum gerektirmez: `index.html` açılır, Three.js CDN'den yüklenir.

## Oyun modları
- **Bota karşı:** Kolay / Orta / Zor
- **İki kişi:** aynı bilgisayarda sırayla
- **Online:** biri **Oda kur** der, ekrana gelen 5 harfli kodu arkadaşına yollar; arkadaşı kodu yazıp **Katıl** der. Bağlantı tarayıcıdan tarayıcıya (WebRTC / PeerJS). Rakibin nişanı, isteka hareketi ve vuruşu canlı görünür; her vuruşun sonucu vuranın bilgisayarından gelir, iki ekran birebir aynı kalır. Oda sahibinin sekmesi açık kalmalı. Online oyun GitHub Pages adresinde çalışır (Claude önizlemesi doğrudan bağlantıya izin vermez). Test için `?net=local` aynı tarayıcıdaki iki sekmeyi bağlar.

## Ortamlar (menüden seçilir, hatırlanır)
- **Modern salon:** brüt beton, LED şeritler, iki yan masa
- **Villa · havuz:** açık meşe parke, boydan cam duvar; dışarıda teras, havuz, şezlonglar, palmiyeler, deniz ve gün batımı güneşi (cam kayıtlarının gölgesi içeri düşer); kuş sesleri
- **Kalabalık salon:** neon halı, atari makineleri, dart, bar; yan masalarda NPC oyuncular aynı fizik motoruyla gerçekten oynar (yürür, eğilir, vurur; topların sesi uzaklığa göre duyulur), salon uğultusu
- **Gökdelen · gece:** ~185 m yükseklikte cam köşe; aşağıda ışıklı şehir, akan trafik (farlar ve stop lambaları), gökdelen ikaz lambaları, yıldızlar ve ay

## Kontroller (PC)
| Girdi | İşlev |
|---|---|
| Sol tık + sürükle | Nişan (yatay), kamera eğimi (dikey); Shift ile hassas |
| ← → | İnce nişan (Shift ile çok ince) |
| Güç çubuğu | Basılı tutup yukarı doğru doldur (aşağıdan yukarı dolar), bırakınca vurur · ya da ↑ ↓ ile ayarla, Boşluk ile vur |
| W A S D / spin topu | Vuruş noktası (üst/alt/yan spin), R ortalar |
| Q E / dikey kaydırıcı | Isteka yüksekliği (masse, swerve) |
| Fare tekerleği | Yakınlaş / uzaklaş |
| V | Üstten görünüm ↔ isteka arkası |
| H | Nişan yardımı: Tam / Kısa / Kapalı (yalnız bota karşı; iki oyunculu ve online oyunda her zaman kapalı, 8 için cep de elle seçilir) |
| F (basılı) | Toplar dönerken 3× hızlandır |
| B | Elde topta beyazı yeniden yerleştir |

## Fizik modeli (`js/physics.js`)
- **Top–çuha:** kayma sürtünmesi (μs = 0.20) ile kayma → yuvarlanma geçişi (temas noktası hızı u = v + ω × r, du/dt = −3.5 μs g û), yuvarlanma direnci (μr = 0.010), dikey eksen spin sönümü.
- **Top–top:** e = 0.95 normal itki + hıza bağlı sürtünme μ(v) = 0.01 + 0.108·e^(−1.088·v) → *throw* (kesme açısında sapma) ve spin aktarımı.
- **Top–bant:** temas noktası bant burnu yüksekliğinde (0.635·2R); hıza bağlı esneklik + sürtünme itkisi → yan spinin bant açısını değiştirmesi, üst spinin banttan sonra öne kıvrılması.
- **Isteka vuruşu:** vuruş noktası (a, b) ve isteka yüksekliği θ ile itki/spin hesabı; yan spinde *squirt* sapması, yüksek istekada *masse/swerve* eğrisi.
- **Çarpışma tespiti:** her 1 ms adımda sürekli (olay tabanlı) — tünelleme yok; kırışta 16 top dahil ~50 ms'de tüm vuruş hesaplanır, sonra 120 fps kaydedilip oynatılır.
- **Isteka geometrisi:** isteka bant burnu (37.5 mm'den 46 mm'ye eğimli), kasa ve diğer topların üstünden geçecek şekilde gerektiğinde kendiliğinden yükselir. Vuruş noktası, isteka yüksekliğine göre değişen geçerli bölgeyle (miscue sınırı) kırpılır; banda yaslı topta alt taraf erişilemez, yalnız üst taraf vurulabilir. Bot da aynı kısıtla oynar.
- **Cepler:** top, merkezi kayrak deliğinin (çuhadaki görsel delikle aynı daire) üstüne geçtiği anda düşer. Düşüş 3B olarak simüle edilir: delik ağzı topu taşıyan bir kenar gibi davranır (yavaş top kenardan devrilerek yavaşça düşer), hızlı top cebin arka duvarına çarpıp iner; duvar ve taban çarpmaları ses olarak duyulur.
- **Masa:** 9 ft (2.54 × 1.27 m), köşe cep ağzı 118 mm, orta cep 134 mm, cep çeneleri açılı segmentler (çene sekmesi gerçek).

## Kurallar (`js/rules.js`, WPA tabanlı)
Kırış (en az 4 top banda değmeli ya da top girmeli), kırışta 8 girerse yeniden yerleştirilir; masa açık → ilk sokulan topla grup atanır; fauller (beyaz cebe, ilk temas yanlış grup, hiç temas yok, temastan sonra bant yok) → rakibe elde top; 8 için cep çağırma zorunlu.

## Bot (`js/bot.js`)
Her top–cep çifti için hayalet top geometrisi → adaylar → fizik motoruyla gerçek simülasyon; *throw* için açı düzeltmesi (sekant), güç/spin varyantları, beyazın sonraki pozisyonu puanlaması, sokamıyorsa savunma vuruşu. Zorluk = nişan gürültüsü + aday sayısı + pozisyon oyunu.

## Dosyalar
```
index.html      arayüz (HUD, menü)
js/main.js      oyun döngüsü, kamera, kontroller
js/physics.js   fizik motoru (DOM'suz, Node'da test edilebilir)
js/rules.js     8-top kuralları
js/bot.js       yapay zekâ
js/scene.js     3B salon, masa, isteka
js/textures.js  prosedürel dokular (harici görsel yok)
js/audio.js     sentezlenmiş sesler
```

## GitHub Pages
Settings → Pages → Branch: `main` / root. Birkaç dakika sonra `https://<kullanıcı>.github.io/bilardo/` adresinde açılır.
