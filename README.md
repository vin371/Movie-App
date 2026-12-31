# 🎬 VietStream — Addon phim Việt cho Nuvio / Stremio

## Movie App: web, PWA và Android

Mở [CPMV Play](https://movie-app-vietstream.onrender.com/app) để xem trực tiếp. Nếu trình duyệt hỗ trợ, có thể cài bản web từ menu của trình duyệt. Trên iPhone, dùng Safari và chọn **Chia sẻ → Thêm vào Màn hình chính**. PWA đã cài nhận giao diện web mới khi mở lại có mạng.

[CPMV Play trên web](https://movie-app-vietstream.onrender.com/web) dùng cùng danh mục, tủ phim và bộ tìm kiếm với `/app` trên cùng trình duyệt. Có thể mở thẳng một truy vấn bằng `/web?q=Conan`. Bộ tìm kiếm lập chỉ mục tên Việt, tên gốc và tên khác, hỗ trợ gõ thiếu từ hoặc bỏ dấu, dùng n-gram và khoảng cách chỉnh sửa để nhận ra lỗi chính tả, rồi xếp hạng bằng BM25. Máy chủ bổ sung phim từ danh mục theo từng đợt và tra thêm ở các nguồn khi cần. Ngày phát hành trên trang phim lấy từ nguồn phim hoặc dữ liệu IMDb qua Cinemeta. Nếu thiếu ngày đầy đủ, giao diện hiện năm khi có.

Nguồn phim mặc định phân phối video và ảnh qua hạ tầng của từng nguồn. Với kho video công khai do bạn quản lý, đặt `VIDEO_CDN_SOURCE_ORIGIN` và `VIDEO_CDN_ORIGIN` để web thử CDN trước, sau đó quay về URL gốc cùng phiên bản khi lỗi. CDN cần chuyển tiếp đúng đường dẫn, hỗ trợ CORS và byte-range. Dịch vụ Render hiện chạy gói miễn phí.

Tab **Tìm kiếm** có nút mic trên trình duyệt hỗ trợ nhận dạng giọng nói. APK Android từ 2.0 dùng trình nhận dạng giọng nói của thiết bị. Logo và biểu tượng PWA được tạo khi build web. Tên và biểu tượng của APK trên màn hình chính cập nhật khi cài bản Android mới.

[Tải APK CPMV Play 2.0](https://github.com/vin371/Movie-App/releases/download/v2.0/CPMV-Play-2.0.apk). Bản này cài song song với VietStream cũ. Tủ phim và lịch sử xem của CPMV Play lưu trên từng trình duyệt hoặc bản cài.

APK Android đã cài cũng tải giao diện từ cùng địa chỉ Render. Các thay đổi giao diện và API không yêu cầu cài lại APK. Nếu sửa mã native trong **android/**, workflow **Build Android APK** có thể chạy thủ công để tạo bản debug phục vụ kiểm thử.

### Trợ giúp và chia sẻ

Dùng **Chia sẻ phim** ở trang chi tiết hoặc **Chia sẻ** trong trình phát để mở đúng phim/tập. Các liên kết mở CPMV Play trên web; không chứa địa chỉ nguồn video hay tiến độ xem.

Dùng **Báo lỗi** trong trình phát để xem địa chỉ liên hệ hỗ trợ. Không có biểu mẫu trong app và app không tự gửi email. Địa chỉ `hotro.cpmvplay@example.com` là địa chỉ mẫu để duyệt giao diện, không nhận thư. Nếu nguồn không phát, chọn **Thử lại** hoặc **Đổi nguồn**. Bản APK mới hiển thị thông báo riêng khi trang chính trả lỗi HTTP.

### GitHub Actions và Render

Giao diện web chạy ReactJS và dùng Button, Pressable và Icon từ gluestack-ui. Chạy **npm run build** để xuất HTML, JavaScript và CSS vào **dist/web**. Lệnh **npm start** tự build trước khi khởi động để tiện chạy tại máy. Chạy **node --test tests/*.test.js** sau khi build để kiểm tra luồng xem và giao diện.

GitHub Actions chạy kiểm tra cú pháp, kiểm thử phát phim và kiểm tra các điểm truy cập web trên PR hoặc khi push lên **main**. Render tự triển khai nhánh **main** sau khi các kiểm tra GitHub thành công. Web Service và PWA dùng cùng máy chủ Node.js với API.

- Dịch vụ quản lý qua Blueprint đọc **autoDeployTrigger: checksPass** từ **render.yaml**.
- Với Web Service tạo thủ công, liên kết **vin371/Movie-App** nhánh **main** và đặt **Settings → Auto-Deploy → After CI Checks Pass**. Dùng build command **npm ci && npm run build**, start command **node server.js** và health check path **/manifest.json**.

Phần API/addon ban đầu dựa trên dự án `henryhnguy/vietstream-nuvio-addon`; giao diện web và phần Android được bổ sung trong repo này.

Addon tổng hợp luồng xem phim từ các nguồn Việt Nam, hỗ trợ đầy đủ **Vietsub (phụ đề), Lồng tiếng, Thuyết minh**.
Việt theo giao thức addon chuẩn của Stremio nên cài trực tiếp vào **Nuvio** (Android/iOS) và **Stremio v4/Web**.

Đã test thật với phim điện ảnh & phim bộ (IMDb ID → stream m3u8 phát trực tiếp).

> 📺 **Muốn dùng không cần server?** Repo còn kèm **plugin Nuvio** (JS chạy trong app, hệ plugin NuvioMobile) tại
> [`nuvio-plugin/`](nuvio-plugin/README.md) — cài bằng URL:
> `https://raw.githubusercontent.com/henryhnguy/vietstream-nuvio-addon/main/nuvio-plugin/manifest.json`

## 📡 Các nguồn được hỗ trợ

| Nguồn | API | Trạng thái | Ghi chú |
|---|---|---|---|
| **KKphim** | `phimapi.com` | ✅ Hoạt động tốt | m3u8 trực tiếp, có sẵn IMDb ID, catalog + thể loại đầy đủ |
| **NguonC** | `phim.nguonc.com/api` | ✅ Hoạt động tốt | Có m3u8 trực tiếp hoặc link StreamC (addon tự giải mã) |
| **Phim4K** | `vsmov.com/api` | ✅ Hoạt động | Nhóm VSMOV 4K, tự giải mã embed → `master.m3u8`, nhiều server Thuyết minh |
| **Tophim (Motchill)** | `tophim.top` | ✅ Hoạt động | Hậu duệ còn sống của nhà **Motchill / PhimMoi** (site tự nhận brand này), gộp thêm stream kkphim/ophim/nguonc; search API + slug theo TMDB ID |
| **VnStream** | cobephim.biz (API riêng) | ⚠️ Tuỳ mạng | Lấy m3u8 từ trang xem phim; một số nhà mạng chặn, khi đó nguồn này tự bỏ qua |
| **OPhim** | `ophim.live` (cấu hình được) | ⚠️ Tuỳ domain | OPhim gốc đã ngừng hoạt động; đổi domain bằng `OPHIM_API_URL` khi cần |

> ℹ️ **Motchill & PhimVui**: các domain cũ (motchill.net, motchilltv.app, motchill.co, phimvui...) đã chết,
> bị chiếm hoặc rao bán (đã kiểm tra thực tế). Tophim chính là nhánh còn hoạt động của cùng hệ nhà —
> khi Motchill ra domain mới chạy cùng CMS, chỉ cần set `TOPHIM_API_URL` là dùng lại được ngay.

Nguồn nào chết/không truy cập được **tự động bỏ qua**, không làm treo addon hay các nguồn khác.

## ✨ Tính năng

- **Streams theo IMDb ID** — Nuvio mở bất kỳ phim nào (tt…), addon tra tên phim qua Cinemeta rồi tìm trên các nguồn Việt.
- **Chấm điểm khớp thông minh** — ưu tiên IMDb ID trùng > tên gốc khớp tuyệt đối > khớp một phần, kèm kiểm tra năm sản xuất và số mùa ("Phần N") để tránh nhầm phim bộ nhiều mùa.
- **Ghi nhãn audio** — mỗi stream ghi rõ `Vietsub / Lồng Tiếng / Thuyết Minh / Song Ngữ` + chất lượng (HD/FHD/4K) để phân biệt ngay trong danh sách stream.
- **Catalog cho Discover** — Phim lẻ, Phim bộ, Chiếu rạp, Hoạt hình, 4K… kèm lọc **thể loại** (Hành Động, Kinh Dị, Tình Cảm…) và phân trang.
- **Tìm kiếm** — gõ tên phim (tiếng Việt không dấu hoặc tiếng Anh) là tìm được trên tất cả nguồn.
- **Meta + danh sách tập** — mở phim từ catalog có đầy đủ poster, mô tả, danh sách tập để xem tiếp.
- **HLS proxy chống 403** — bọc m3u8/segment, tự gắn Referer/Origin cho nguồn cần (mặc định: NguonC/StreamC).
- **Cache nhiều lớp** — catalog/search/meta/detail đều có TTL, giảm số request về nguồn.

## 🚀 Chạy local

Cần Node.js ≥ 18.

```bash
npm install
npm start
# → Manifest: http://localhost:7001/manifest.json
```

Trang chủ addon (xem trạng thái nguồn): http://localhost:7001/

## 📲 Cài vào Nuvio

1. Mở **Nuvio → Settings → Addons → Add Addon** (hoặc nút ➕ ở mục Addons).
2. Dán URL manifest:
   - Máy tính và điện thoại **cùng mạng Wi-Fi**: `http://<IP-máy-tính>:7001/manifest.json`
     (Xem IP bằng `ipconfig` trên Windows / `ifconfig` trên macOS-Linux. Ví dụ: `http://192.168.1.10:7001/manifest.json`)
   - Đã deploy lên cloud: dùng URL public, VD `https://ten-app.onrender.com/manifest.json`
3. Xác nhận — addon hiện trong Discover với các catalog phim Việt.

Stremio v4/Web cài y hệt: dán manifest URL vào ô *Add addon*.

## ☁️ Deploy (một cú bấm)

**Render — khuyên dùng, gói free** (region Singapore gần Việt Nam nhất):

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/henryhnguy/vietstream-nuvio-addon)

Bấm nút → đăng nhập Render bằng GitHub → chọn tên service → **Apply**. Xong lấy URL dạng `https://vietstream-addon.onrender.com`, manifest là `https://vietstream-addon.onrender.com/manifest.json`.

> Gói free của Render sẽ ngủ sau ~15 phút không ai truy cập; lần mở đầu tiên mất 30–60 giây để thức dậy (Nuvio chỉ cần đợi thêm chút khi mở lần đầu).

**Railway** (có giới hạn free hàng tháng):

[![Deploy on Railway](https://railway.com/button.svg)](https://railway.app/new/template?template=https://github.com/henryhnguy/vietstream-nuvio-addon)

**Fly.io / VPS (Docker):** repo có sẵn `fly.toml` — cài [flyctl](https://fly.io/docs/flyctl/), chạy `flyctl launch` rồi `flyctl deploy`. Hoặc VPS bất kỳ:

```bash
docker build -t vietstream-addon .
docker run -d -p 7001:7001 --name vietstream vietstream-addon
```

## ⚙️ Biến môi trường

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `PORT` | `7001` | Cổng HTTP |
| `PROVIDERS` | (tất cả) | Chỉ bật các nguồn liệt kê, VD `kkphim,nguonc,phim4k` |
| `PROXY_PROVIDERS` | `nguonc` | Nguồn đi qua HLS proxy: danh sách, `*` (tất cả), `none` |
| `KKPHIM_API_URL` | `https://phimapi.com` | API KKphim |
| `NGUONC_API_URL` | `https://phim.nguonc.com/api` | API NguonC (tự fallback `nguonc.com/api`) |
| `PHIM4K_API_URL` | `https://vsmov.com/api` | API Phim4K/VSMOV |
| `TOPHIM_API_URL` | `https://tophim.top` | API Tophim (nhà Motchill/PhimMoi) |
| `OPHIM_API_URL` | `https://www.ophim.live` | API OPhim (đổi khi có domain clone mới) |
| `VNSTREAM_API_URL` | (API cobephim) | API VnStream |
| `VNSTREAM_SITE_URL` | `https://cobephim.biz` | Trang web VnStream |
| `CINEMETA_URL` | `https://v3-cinemeta.strem.io` | Cinemeta (tra IMDb → tên phim) |
| `TIMEOUT` / `TIMEOUT_STREAM` | `8000` / `9000` | Timeout request (ms) |
| `DEBUG` | — | Đặt `1` để log chi tiết catalog |

## 🔌 API của addon (cho dev)

| Endpoint | Mô tả |
|---|---|
| `GET /manifest.json` | Manifest Stremio/Nuvio |
| `GET /stream/movie/{tt…}.json` | Streams cho phim lẻ |
| `GET /stream/series/{tt…}:{season}:{episode}.json` | Streams cho tập phim bộ |
| `GET /stream/movie/kk_{slug}.json` | Stream trực tiếp theo ID nguồn (`kk_`, `op_`, `nc_`, `vn_`, `p4k_`) |
| `GET /catalog/{type}/{catalog}.json` | Catalog (VD `catalog/movie/kkphim-phim-le.json`) |
| `GET /catalog/{type}/{catalog}/genre=X&skip=20.json` | Lọc thể loại / phân trang |
| `GET /catalog/{type}/{catalog}/search=…json` | Tìm kiếm |
| `GET /meta/{type}/{prefix}_{slug}.json` | Chi tiết phim + danh sách tập |
| `GET /hls/manifest.m3u8?url=…&ref=…` | HLS proxy (m3u8) |
| `GET /hls/seg?url=…&ref=…` | HLS proxy (segment/key) |

## 🧩 Thêm nguồn mới

Mỗi nguồn là một file trong `src/providers/` kế thừa `BaseProvider`, cài 4 hàm:
`search(q)`, `listCatalog(kind, extra)`, `detail(slug)`, `streamsFromSlug(slug, type, season, episode)`.
Sau đó khai báo trong `src/config.js` (`PROVIDERS`) và `src/manifest.js` (`CATALOG_DEFS`). Xem `kkphim.js` làm mẫu.

## 🩺 Xử lý sự cố

- **Không hiện stream cho phim nào** — kiểm tra máy có truy cập được `phimapi.com`, `phim.nguonc.com` không (DNS/vpn); xem log server.
- **Stream nguồn X hết hoạt động** — các nguồn Việt đổi domain rất thường xuyên; chỉ cần set biến môi trường API URL tương ứng, không phải sửa code.
- **Stream bị 403 khi phát** — bật proxy cho nguồn đó: `PROXY_PROVIDERS=nguonc,tennguon`.
- **Phim bộ nhiều mùa ra sai tập** — addon thử 3 ứng viên khớp tốt nhất theo mùa; một số nguồn đánh số tập liên tục nên có thể lệch, thử stream của nguồn khác.

## ⚠️ Lưu ý

Addon chỉ **tổng hợp và trỏ tới** các API công khai của bên thứ ba, không lưu trữ nội dung nào.
Dành cho mục đích cá nhân và học tập; người dùng tự chịu trách nhiệm khi sử dụng theo quy định địa phương.



### Phim đang chiếu và trailer
Đặt `TMDB_ACCESS_TOKEN` (API Read Access Token) phía máy chủ Render hoặc biến môi trường local; không đưa token vào mã nguồn. Danh mục theo khu vực VN/ngôn ngữ vi-VN, cache 6 giờ theo ngày Việt Nam; TMDB là danh sách đợt phát hành, không phải lịch suất chiếu chính xác từng rạp. Nếu thiếu token hoặc TMDB lỗi, mục phim online vẫn hoạt động độc lập. Trailer chính thức từ YouTube được ưu tiên theo ngôn ngữ. Khi chưa xác định được phim online theo IMDb và nguồn trả về, chỉ hiện trailer.

### Splash khi Render khởi động

CPMV Play dùng tiến trình **ước tính**, tối đa 90% cho đến khi máy chủ phản hồi
đúng dữ liệu tại `/api/startup-ready` và giao diện đầu tiên đã hiển thị.
Nếu mất kết nối hoặc quá 90 giây, người dùng có thể thử lại.
PWA chỉ lưu shell hợp lệ, không lưu trang chờ Render hoặc phản hồi HTML thay cho JS/CSS.

Lần truy cập đầu tiên vào URL web Render khi dịch vụ đang ngủ vẫn có thể hiện
trang chờ mặc định của Render (HTML chưa được gửi đến trình duyệt).
Để có splash ngay cả lúc đó, triển khai **Static Site riêng** với build command
`node scripts/build-launcher.cjs` và publish directory `dist/launcher`.
Trang này kiểm tra readiness rồi dùng URL web Render gốc (giữ query/hash),
nên tủ phim và lịch sử vẫn nằm tại origin cũ. Dùng URL launcher làm địa chỉ
chia sẻ chính; không thay backend hoặc URL APK. Không cần token riêng cho launcher.

Android 2.1 (versionCode 13) thêm splash native trước khi WebView tải.
Cần triển khai web trước, sau đó build và ký APK bằng **cùng khóa ký** bản
CPMV Play 2.0 để cập nhật tại chỗ, không gỡ bản cũ hay xóa dữ liệu.
Chỉ cập nhật web thì splash native chưa có trên APK đã cài.

Render Blueprint khai báo Static Site độc lập cho launcher; xác minh URL thật trong Dashboard sau khi đồng bộ. Static Site dùng hạn mức băng thông và build của workspace. Logo TMDB là bản chính thức, không chỉnh sửa: https://www.themoviedb.org/about/logos-attribution ; tuân thủ điều khoản sử dụng của nguồn.


### Tìm phim bằng PhoWhisper-small trên máy

Chạy `uv run --python 3.12 --script scripts/phowhisper.py` với biến `PHOWHISPER_PORT=7020`, rồi đặt cùng biến khi chạy máy chủ CPMV Play bằng `npm start`. Worker tải bản PhoWhisper-small INT8 ở lần chạy đầu, chỉ lắng nghe ở loopback và xử lý WAV trong bộ nhớ. Khi chưa cấu hình worker, app tiếp tục dùng cách nhận dạng tích hợp sẵn. Android WebView cần bản có hỗ trợ cấp quyền ghi âm; `/app` trong trình duyệt hỗ trợ mic ngay trên localhost.

Mô hình dựa trên [PhoWhisper của VinAI Research](https://github.com/VinAIResearch/PhoWhisper), dùng [bản chuyển đổi CTranslate2 INT8](https://huggingface.co/mrdoanit/PhoWhisper-small-ct2-int8).
