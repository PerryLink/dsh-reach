<div align="center">

# dsh-reach

**DeepSeek Harness के लिए मल्टी-चैनल IM निर्णय और रिमोट-कंट्रोल ब्रिज: किसी भी वर्कस्पेस के स्वीकृति/प्रश्न कार्ड चैट में भेजें और वहीं से उत्तर दें**

वर्तमान संस्करण `v0.3.1` · `Frozen` · `DSH >=0.2.0-0 <0.5.0-0` · `Node ^22.19.0 || ^24.22.3 || >=26.13.1` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · **हिन्दी** · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

> **रखरखाव स्थिति (Frozen)**: `2026-10-05` से नई सुविधाएँ बंद हैं; केवल संगतता और वास्तविक बग सुधार जारी हैं (`0.4.1-alpha.1` संरेखित)। नए परिनियोजन के लिए एकीकृत `dsh-phone-inbox` देखें।

## समस्या और उद्देश्य

डेस्क से दूर होने पर जब DSH सत्र किसी स्वीकृति या प्रश्न कार्ड पर रुक जाता है, तो कार्य अटक जाता है। `dsh-reach` सभी वर्कस्पेस के `approval/request` और `user-questions/request` को सुनकर स्थिर `#token` व `P{n}` आईडी के साथ WeChat iLink, Telegram, Feishu तथा `0.3.0` एकीकृत Slack/Discord/WeCom/DingTalk पर मिरर करता है, और चैट से `1`/`2` या `/rp`/`/rq` उत्तर देने देता है।

- **क्रॉस-सत्र निर्णय मिररिंग**: GUI और IM के बीच पहला उत्तर विजयी होता है; बैच उत्तर (`P1=1 P2=2`, `P1=Q1=2`) और वैकल्पिक `authCode` (`:<code>`) समर्थित हैं।
- **Fail-Closed पेयरिंग और ब्रूट-फ़ोर्स लॉकआउट**: डिफ़ॉल्ट रूप से कोई अधिकृत नहीं होता; `allowFrom` रिक्त होने पर लॉग/सेटिंग्स पृष्ठ के वन-टाइम पेयरिंग कोड से ही स्वामित्व मिलता है (`crypto.timingSafeEqual` व 5 प्रयास / 5 मिनट लॉकआउट)।
- **सत्र कंसोल और ओपन पुश सेवा**: `/status`, `/silent`, `/tasks`, `/enter`, `/stop` कमांड, `reach_send` टूल, `ctx.reachChannels` रजिस्ट्री और वैकल्पिक लूपबैक-ओनली `POST /reach/api/push` प्रदान करता है।

## आर्किटेक्चर और डेटा प्रवाह

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-reach-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-reach-flow-v5-light.svg">
  <img alt="dsh-reach मल्टी-चैनल IM निर्णय ब्रिज आर्किटेक्चर" src="docs/assets/dsh-reach-flow-v5-light.svg" width="100%">
</picture>

1. **होस्ट इवेंट मिररिंग**: गैर-हस्तक्षेपी `ctx.on()` (हमेशा `next()` को सौंपते हुए) से स्वीकृति/प्रश्न इवेंट पढ़कर `#token` और `P{n}` कार्ड बनाता है।
2. **प्रमाणीकरण और दर नियंत्रण**: हर इनबाउंड संदेश पर `allowFrom` या पेयरिंग स्थिति (लॉकआउट सहित) और वैकल्पिक `authCode` जाँची जाती है; आउटबाउंड को `maxQueue`, `sendBudget`, `windowSec` व `digestSec` नियंत्रित करते हैं।
3. **नेटिव वॉटरफ़ॉल और कंसोल**: उत्तर नेटिव pending waterfall में लिखे जाते हैं, चैट कमांड लक्षित सत्र नियंत्रित करते हैं, और **Settings → Plugins → IM Bridge** QR री-स्कैन व लॉगआउट देता है।

## 3-मिनट क्विकस्टार्ट

### 1. प्लगइन इंस्टॉल करें

```bash
dsh plugin --profile web add dsh-reach
```

इंस्टॉलेशन के बाद `cordis.patch.yml` लागू करने हेतु DSH पुनः प्रारंभ करें।

### 2. पेयर करें और कार्ड का उत्तर दें

**Settings → Plugins → IM Bridge** में QR स्कैन या चैनल टोकन सेट करें, लॉग/सेटिंग्स का वन-टाइम पेयरिंग कोड बॉट को भेजें, फिर आने वाले कार्ड पर उत्तर दें:

```text
1
P1=1 P2=2
/rp
/rq
```

## कमांड और क्षमताएँ

| सतह | प्रकार | विवरण |
| :--- | :--- | :--- |
| `1` / `2` / `P1=1` | कार्ड उत्तर | लंबित स्वीकृति/प्रश्न कार्ड स्वीकृत, अस्वीकृत या उत्तरित करें |
| `/rp` / `/rq` | चैट कमांड | सभी लंबित स्वीकृति कार्ड / प्रश्न कार्ड अस्वीकृत करें |
| `/status` / `/tasks` / `/history` | चैट कमांड | ब्रिज स्थिति, बैकग्राउंड कार्य और हालिया सत्र इतिहास देखें |
| `/silent` / `/notify` / `/enter` / `/stop` | चैट कमांड | साइलेंट मोड बदलें, सत्र चुनें या चालू रन रोकें |
| `reach_send` | टूल | सक्रिय टेक्स्ट सूचना भेजें (पथ-जाँचित `filePath` केवल टेक्स्ट रूप में जुड़ता है) |
| `POST /reach/api/push` | HTTP रूट | केवल `pushToken` सेट होने पर सक्रिय (लूपबैक + Bearer टोकन + 64 KiB सीमा) |
| **Settings → Plugins → IM Bridge** | Web UI | चैनल स्थिति, लंबित गिनती, स्विच, अनुमति सूची और QR री-स्कैन/लॉगआउट |

## कॉन्फ़िगरेशन

सभी 16 प्रोफ़ाइल कुंजियाँ Schemastery द्वारा सत्यापित हैं (अमान्य मान लोड पर तुरंत त्रुटि देते हैं):

| कुंजी | डिफ़ॉल्ट | विवरण |
| :--- | :--- | :--- |
| `crossSessionNotify` | `true` | किसी भी वर्कस्पेस/सत्र के निर्णय कार्ड पुश करने का मास्टर स्विच |
| `notifyTaskEvents` | `false` | बैकग्राउंड कार्य पूर्ण या विफल होने पर सूचना भेजें |
| `cardTimeoutSec` | `1800` | निर्णय कार्ड सॉफ्ट टाइमआउट सेकंड में (`0` = अनंत प्रतीक्षा) |
| `approvalOnTimeout` | `delegate` | टाइमआउट नीति: `delegate` (GUI श्रृंखला) / `reject` / `wait` |
| `textChunkLimit` | `4000` | लंबे उत्तरों को विभाजित करने की प्रति-संदेश वर्ण सीमा |
| `silent` | `false` | चरण-दर-चरण स्ट्रीमिंग के बिना केवल अंतिम उत्तर भेजें |
| `cwd` | `""` | नए IM सत्रों की डिफ़ॉल्ट कार्य डायरेक्टरी (रिक्त = होस्ट cwd) |
| `baseUrl` | iLink डिफ़ॉल्ट | WeChat iLink गेटवे URL (`cdnBaseUrl` / `botType` के साथ) |
| `allowFrom` | `[]` | प्रेषक अनुमति सूची (रिक्त होने पर पेयरिंग कोड अनिवार्य) |
| `queueMode` | `queue` | व्यस्त सत्र वितरण मोड: `queue` या `steer` |
| `maxQueue` | `50` | आउटबाउंड कतार सीमा (`sendBudget` / `windowSec` के साथ) |
| `denyUnauthorized` | `false` | अज्ञात प्रेषक को मौन अनदेखा (`true`) या सूचना (`false`) दें |
| `authCode` | `""` | वैकल्पिक निर्णय कोड (हर उत्तर के अंत में `:<code>` अनिवार्य) |
| `digestSec` | `300` | डाइजेस्ट बैच विंडो सेकंड में (`0` = बंद) |
| `pushToken` | `""` | `POST /reach/api/push` के लिए Bearer टोकन (रिक्त = HTTP रूट बंद) |
| `telegramToken` | `""` | Telegram चैनल का Bot टोकन |

## सुरक्षा सीमाएँ और विकास सत्यापन

- **ग्रुप चैट पहचान और लूपबैक सीमा**: Telegram, Feishu, QQ, DingTalk और WeCom में `sender` चैट/ग्रुप ID होती है; किसी ग्रुप को अनुमति या पेयर करने से उसके सभी सदस्यों को स्वीकृति व नियंत्रण अधिकार मिल जाते हैं। `POST /reach/api/push` डिफ़ॉल्ट रूप से बंद है और केवल लूपबैक + Bearer टोकन स्वीकार करता है। विवरण [SECURITY.md](SECURITY.md) में देखें।
- **स्थानीय सत्यापन और लाइसेंस**: lint, यूनिट टेस्ट और 11-भाषा README सिंक के लिए `pnpm run check` चलाएँ। विवरण [ARCHITECTURE.md](ARCHITECTURE.md) और [docs/LIVE-VERIFICATION.md](docs/LIVE-VERIFICATION.md) में देखें। [Apache-2.0](LICENSE) लाइसेंस।
