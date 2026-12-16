# Cây thông chung

Hai người cùng chăm một cây thông đến tối 23/12 (18:00 giờ Việt Nam). Mọi thay đổi hiện ngay trên máy người kia.

## Luật chăm cây

- Mỗi ngày có hai buổi 12 tiếng: **buổi sáng 0:00–11:59** và **buổi tối 12:00–23:59**.
- Trong mỗi buổi, **mỗi người** phải tự tưới một lần: giữ nút để rót, thả tay khi mực nước nằm trong vạch sáng. Quá vạch là úng rễ.
- Vào cây khi buổi chỉ còn dưới 2 tiếng thì buổi đó chưa bắt buộc với bạn.
- Bón phân một lần vào ngày lá kim ngả vàng (15, 18, 21/12), ai bón cũng được. Bón vào ngày lá còn xanh là bón thừa.
- Quên hoặc chăm sai thì sổ ghi lại ai và hôm nào. Cây vẫn lớn theo ngày, và tối 23/12 hai người **luôn** được trang trí cây và tải ảnh về.

## Cách dùng

1. Một người nhập tên, bấm **Tạo cây mới**, rồi **Sao chép link mời** gửi cho người kia.
2. Người kia mở link, nhập tên và vào cây. Mỗi cây tối đa 2 người.
3. Dùng đúng tên đã nhập nếu mở cây trên máy khác.

`/?demo` xem cây đã lớn ở tối 23/12 và thử trang trí (không lưu gì).

## Kỹ thuật

- Trang tĩnh (`index.html`, `style.css`, `app.js`) và luật chung `rules.js` dùng cho cả trình duyệt và server.
- `api/tree.js`: tạo cây, vào cây, tưới, bón phân, trang trí. `api/stream.js`: luồng sự kiện (SSE) đẩy trạng thái mới qua Redis pub/sub.
- Dữ liệu lưu trên Upstash Redis (Vercel Marketplace), biến môi trường `KV_REST_API_URL`, `KV_REST_API_TOKEN`, `REDIS_URL`.

Chạy ở máy: `vercel env pull` rồi `vercel dev`.
