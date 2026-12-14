# Cây thông bên cửa sổ

Trang web tĩnh: mỗi ngày từ lúc bạn mở trang đến tối 23/12 (18:00), bạn tưới nước và bón phân cho một cây thông.

- **Tưới nước:** giữ nút để rót, thả tay khi mực nước nằm trong vạch sáng. Quá vạch là úng rễ, ngày đó tính là chăm sai.
- **Bón phân:** chỉ bón khi lá kim ngả vàng (ngày 15, 18, 21). Bón vào ngày lá còn xanh là bón thừa.
- Ngày nào chăm đúng thì cây lớn thêm. Chăm đúng **tất cả** các ngày thì tối 23/12 được trang trí cây (ngôi sao, châu, chuông, đèn, kẹo gậy) và tải ảnh về.

Dữ liệu lưu trong `localStorage` của trình duyệt.

## Xem trước

- `/?demo` — xem cây đã lớn ở tối 23/12 và thử trang trí (không lưu, không ảnh hưởng cây thật).
- `/?now=2026-12-15T10:00` — chỉnh giờ để thử, chỉ có tác dụng khi chạy ở `localhost`.

## Chạy ở máy

```
python -m http.server 5173
```

## Deploy

Không cần build. Import repo vào Vercel, chọn Framework Preset "Other", để trống build command.
