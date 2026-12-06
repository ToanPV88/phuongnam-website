# Sinh nội dung 10 trang tuyến từ khảo sát chủ doanh nghiệp ngày 06/12/2026 (mục 10).
# Mỗi trang có nội dung riêng; không có giá, không có thời gian vận chuyển (chưa có số liệu thật).
# Chạy một lần: python3 scripts/gen-routes-2026-12-06.py
import json, os

EVIDENCE = [{"type": "owner_survey", "ref": "Khảo sát thông tin website, mục 10 'Các tuyến vận chuyển thường xuyên'", "date": "2026-12-06"}]
COMMON = {
    "demo": False, "pricing_optional": None, "transit_optional": None, "case_example": None,
    "evidence": EVIDENCE, "service_confirmed": True, "editorial_approved": True,
    "reviewer": "Chủ doanh nghiệp (khảo sát 06/12/2026)", "reviewed_at": "2026-12-06", "publish_status": "published",
}
HCM_PICKUP = ["Các quận, phường của TP. Hồ Chí Minh: lấy tận kho, xưởng, cửa hàng",
              "Khu vực Bình Dương, Bà Rịa – Vũng Tàu cũ (nay thuộc TP. Hồ Chí Minh): xác nhận khi báo giá"]
HCM_DELIVERY = ["Giao tận nơi trong TP. Hồ Chí Minh: kho, xưởng, cửa hàng, công trình",
                "Khu vực Bình Dương, Bà Rịa – Vũng Tàu cũ: xác nhận khi báo giá"]
MACHINE = "Máy móc: báo trước kích thước, trọng lượng từng kiện và điểm có xe nâng/cẩu hay không để chọn xe phù hợp."
FURNITURE = "Nội thất, đồ gia dụng: bọc màng PE hoặc mút xốp các góc cạnh, tháo rời chân, kính, gương nếu được."
DRY = "Hàng khô đóng thùng: dán nhãn số kiện, ghi tên người nhận trên từng kiện để giao đủ, đúng."

routes = {
"ho-chi-minh__ha-noi": dict(
    service_types=["nguyen-chuyen", "hang-ghep", "may-moc", "hang-gap"],
    summary="Tuyến Bắc – Nam chiều ra: chúng tôi nhận hàng tận nơi tại TP. Hồ Chí Minh và giao tận nơi tại Hà Nội. Phù hợp hàng của nhà máy, nhà phân phối, công ty thương mại cần chuyển máy móc, nội thất, hàng khô ra miền Bắc.",
    pickup_areas=HCM_PICKUP,
    delivery_areas=["Các quận, huyện của Hà Nội", "Khu công nghiệp quanh Hà Nội như Thăng Long, Quang Minh, Nội Bài: giao tận cổng kho"],
    constraints=["Xe vào nội đô Hà Nội theo khung giờ cho phép xe tải; giờ giao cụ thể thống nhất khi báo giá",
                 "Hàng quá khổ, quá tải cần báo trước để kiểm tra xe và giấy phép phù hợp"],
    packing_notes=[MACHINE, FURNITURE, "Hàng đi đường dài: chèn chặt, không để kiện xô lệch trong thùng xe."],
    faq=[{"q": "Có nhận hàng lẻ vài kiện từ TP.HCM ra Hà Nội không?", "a": "Có. Lô nhỏ đi hàng ghép, tính theo khối lượng hoặc thể tích; lô lớn nên đi nguyên chuyến để chủ động giờ giao."},
         {"q": "Có xuất hóa đơn VAT cho tuyến này không?", "a": "Có, chúng tôi xuất hóa đơn VAT theo yêu cầu. Bạn ghi chú khi gửi yêu cầu báo giá."}],
),
"ha-noi__ho-chi-minh": dict(
    service_types=["nguyen-chuyen", "hang-ghep", "may-moc"],
    summary="Chiều về từ Hà Nội vào TP. Hồ Chí Minh: lấy hàng tận nơi tại Hà Nội và các khu công nghiệp lân cận, giao tận kho, xưởng, cửa hàng của bạn trong TP. Hồ Chí Minh. Thích hợp nhập hàng từ nhà cung cấp phía Bắc về kho phía Nam.",
    pickup_areas=["Các quận, huyện của Hà Nội", "Khu công nghiệp quanh Hà Nội: lấy tận kho nhà cung cấp"],
    delivery_areas=HCM_DELIVERY,
    constraints=["Lấy hàng tại kho nhà cung cấp: cần thông tin người liên hệ và giờ mở kho bên đó",
                 "Giờ giao trong nội thành TP. Hồ Chí Minh tuân theo quy định giờ cấm tải"],
    packing_notes=["Hàng lấy từ nhà cung cấp: kiểm đếm số kiện khi nhận và đối chiếu khi giao, có biên bản nếu bạn cần.", DRY],
    faq=[{"q": "Tôi ở TP.HCM, nhà cung cấp ở Hà Nội thì làm sao?", "a": "Bạn gửi thông tin người liên hệ bên nhà cung cấp, chúng tôi hẹn giờ lấy hàng và báo cho bạn khi hàng đã lên xe."},
         {"q": "Có ghép hàng chiều Hà Nội về TP.HCM không?", "a": "Có, với lô nhỏ. Chúng tôi báo lịch xe ghép phù hợp khi bạn gửi yêu cầu."}],
),
"ho-chi-minh__hung-yen": dict(
    service_types=["nguyen-chuyen", "hang-ghep", "may-moc"],
    summary="Chở hàng từ TP. Hồ Chí Minh ra Hưng Yên (gồm cả Thái Bình cũ), giao tận nơi đến nhà máy, kho trong các khu công nghiệp. Phù hợp máy móc, linh kiện, nguyên vật liệu cho xưởng sản xuất phía Bắc.",
    pickup_areas=HCM_PICKUP,
    delivery_areas=["Các khu công nghiệp Hưng Yên như Phố Nối A, Thăng Long II, Minh Đức", "Khu vực Thái Bình cũ (nay thuộc Hưng Yên): giao tận nơi, xác nhận địa chỉ khi báo giá"],
    constraints=["Giao vào khu công nghiệp: báo trước tên công ty nhận, cổng giao và giờ nhận hàng của nhà máy"],
    packing_notes=[MACHINE, "Linh kiện, nguyên liệu đóng pallet: quấn màng, ghi mã hàng để kho nhận kiểm nhanh."],
    faq=[{"q": "Hưng Yên mới gồm những khu vực nào?", "a": "Từ 12/6/2025, Hưng Yên gồm Hưng Yên và Thái Bình cũ. Bạn ghi địa chỉ theo tên cũ hay mới đều được."},
         {"q": "Có giao vào khu công nghiệp có kiểm soát cổng không?", "a": "Có. Bạn cung cấp thông tin đăng ký xe vào cổng (nếu nhà máy yêu cầu), chúng tôi chuẩn bị trước."}],
),
"hung-yen__ho-chi-minh": dict(
    service_types=["nguyen-chuyen", "hang-ghep"],
    summary="Chiều từ Hưng Yên (gồm Thái Bình cũ) vào TP. Hồ Chí Minh: lấy hàng thành phẩm tại nhà máy, kho ở Hưng Yên và giao tận nơi cho nhà phân phối, đại lý, cửa hàng trong TP. Hồ Chí Minh.",
    pickup_areas=["Nhà máy, kho trong các khu công nghiệp Hưng Yên", "Khu vực Thái Bình cũ: lấy tận nơi, xác nhận khi báo giá"],
    delivery_areas=HCM_DELIVERY + ["Giao nhiều điểm (nhà phân phối, đại lý) trên cùng chuyến khi thống nhất trước"],
    constraints=["Giao nhiều điểm: gửi danh sách địa chỉ và số kiện từng điểm để sắp lịch"],
    packing_notes=[DRY, "Thành phẩm nhiều mã: tách kiện theo từng điểm giao để giao nhanh, tránh nhầm."],
    faq=[{"q": "Có giao nhiều đại lý ở TP.HCM trên cùng một chuyến không?", "a": "Có thể, nếu các điểm được thống nhất khi báo giá. Chi phí giao thêm điểm được ghi rõ trong báo giá."},
         {"q": "Hàng của tôi ở Thái Bình cũ có nhận không?", "a": "Có, Thái Bình cũ nay thuộc Hưng Yên và nằm trong tuyến này. Bạn gửi địa chỉ cụ thể để chúng tôi xác nhận."}],
),
"ho-chi-minh__phu-tho": dict(
    service_types=["nguyen-chuyen", "hang-ghep", "may-moc"],
    summary="Tuyến TP. Hồ Chí Minh đi khu vực Vĩnh Phúc cũ (nay thuộc tỉnh Phú Thọ): giao tận nơi đến nhà máy, kho tại các khu công nghiệp. Phù hợp máy móc, thiết bị và nguyên vật liệu cho sản xuất.",
    pickup_areas=HCM_PICKUP,
    delivery_areas=["Khu vực Vĩnh Phúc cũ: các khu công nghiệp như Khai Quang, Bình Xuyên, Bá Thiện", "Các khu vực khác của Phú Thọ mới (gồm Phú Thọ, Hòa Bình cũ): xác nhận khi báo giá"],
    constraints=["Máy móc lớn: cần thông tin phương tiện bốc dỡ tại nhà máy nhận (xe nâng, cẩu) trước khi chốt xe"],
    packing_notes=[MACHINE, "Thiết bị có bộ phận rời: đóng kiện riêng, dán nhãn để lắp lại dễ dàng."],
    faq=[{"q": "Vĩnh Phúc giờ là tỉnh nào?", "a": "Từ 12/6/2025, Vĩnh Phúc nhập vào tỉnh Phú Thọ. Bạn cứ ghi địa chỉ Vĩnh Phúc cũ, chúng tôi vẫn hiểu đúng."},
         {"q": "Có chở máy móc ra Vĩnh Phúc cũ không?", "a": "Có. Bạn gửi kích thước, trọng lượng máy và điều kiện bốc dỡ hai đầu để chúng tôi chọn xe và báo giá."}],
),
"phu-tho__ho-chi-minh": dict(
    service_types=["nguyen-chuyen", "hang-ghep"],
    summary="Chiều từ khu vực Vĩnh Phúc cũ (nay thuộc Phú Thọ) vào TP. Hồ Chí Minh: lấy hàng tận nhà máy, kho và giao tận nơi trong TP. Hồ Chí Minh. Phù hợp linh kiện, thành phẩm từ các khu công nghiệp phía Bắc.",
    pickup_areas=["Khu vực Vĩnh Phúc cũ: nhà máy, kho trong các khu công nghiệp", "Các khu vực khác của Phú Thọ mới: xác nhận khi báo giá"],
    delivery_areas=HCM_DELIVERY,
    constraints=["Lấy hàng theo giờ xuất kho của nhà máy: báo trước để hẹn xe đúng ca"],
    packing_notes=["Linh kiện điện tử, hàng dễ móp: đóng thùng carton cứng, chèn xốp, xếp pallet.", DRY],
    faq=[{"q": "Có lấy hàng tại khu công nghiệp ở Vĩnh Phúc cũ không?", "a": "Có. Bạn gửi tên công ty, địa chỉ kho và giờ xuất hàng, chúng tôi hẹn xe đến lấy."},
         {"q": "Hàng về TP.HCM có giao vào kho ngoại thành không?", "a": "Có, chúng tôi giao tận nơi cả nội thành và ngoại thành TP. Hồ Chí Minh."}],
),
"ho-chi-minh__mien-tay": dict(
    service_types=["nguyen-chuyen", "hang-ghep", "may-moc", "hang-gap"],
    summary="Chở hàng từ TP. Hồ Chí Minh xuống các tỉnh miền Tây: giao tận nơi cho cửa hàng, đại lý, chủ kho, công trình và hộ kinh doanh. Nhận cả hàng nguyên chuyến, hàng ghép vài kiện, máy móc và nội thất.",
    pickup_areas=HCM_PICKUP,
    delivery_areas=["Thành phố, thị xã và các huyện cũ của các tỉnh miền Tây", "Điểm giao xa trung tâm hoặc đường nhỏ: xác nhận loại xe khi báo giá"],
    constraints=["Một số tuyến đường nhỏ, cầu có giới hạn tải: chúng tôi chọn loại xe phù hợp và báo trước nếu cần trung chuyển"],
    packing_notes=[FURNITURE, DRY, "Mùa mưa: hàng sợ ẩm nên bọc nilon hoặc đóng thùng kín."],
    faq=[{"q": "Có giao tận cửa hàng ở huyện, xã không?", "a": "Có, với địa chỉ xe tải vào được. Bạn gửi địa chỉ cụ thể, chúng tôi báo loại xe và phương án giao."},
         {"q": "Gửi vài kiện hàng xuống miền Tây có được không?", "a": "Được. Lô nhỏ đi hàng ghép, tính theo khối lượng hoặc thể tích thực tế."}],
),
"mien-tay__ho-chi-minh": dict(
    service_types=["nguyen-chuyen", "hang-ghep"],
    summary="Chiều từ các tỉnh miền Tây lên TP. Hồ Chí Minh: lấy hàng tận nơi tại cửa hàng, kho, xưởng ở miền Tây và giao tận nơi trong TP. Hồ Chí Minh. Phù hợp hàng khô, hàng hóa của hộ kinh doanh và doanh nghiệp địa phương.",
    pickup_areas=["Thành phố, thị xã và các huyện cũ của các tỉnh miền Tây: lấy tận nơi", "Điểm lấy hàng ở đường nhỏ: báo trước để chọn xe phù hợp"],
    delivery_areas=HCM_DELIVERY,
    constraints=["Chúng tôi chỉ nhận hàng khô thông thường, máy móc, nội thất; không nhận hàng cần xe lạnh"],
    packing_notes=[DRY, "Hàng bao, bao tải: buộc chắc miệng bao, xếp gọn để không rơi vãi khi vận chuyển."],
    faq=[{"q": "Có nhận hàng nông sản tươi, hàng đông lạnh không?", "a": "Hiện chúng tôi nhận hàng khô thông thường, máy móc, nội thất, đồ gia dụng; không có xe lạnh. Hàng nông sản khô đóng bao vẫn nhận được."},
         {"q": "Lấy hàng ở miền Tây giao vào chợ, kho ở TP.HCM được không?", "a": "Được, nếu xe tải vào được và đúng giờ cho phép. Bạn gửi địa chỉ giao để chúng tôi kiểm tra."}],
),
"ho-chi-minh__mien-trung": dict(
    service_types=["nguyen-chuyen", "hang-ghep", "may-moc"],
    summary="Chở hàng từ TP. Hồ Chí Minh đi các tỉnh miền Trung, giao tận nơi tại thành phố, khu công nghiệp và các huyện. Phù hợp máy móc, nội thất, hàng khô của nhà phân phối, đại lý và công trình.",
    pickup_areas=HCM_PICKUP,
    delivery_areas=["Các tỉnh, thành miền Trung dọc quốc lộ 1 và Tây Nguyên cũ (nay thuộc Gia Lai, Đắk Lắk, Lâm Đồng, Quảng Ngãi)", "Điểm giao vùng sâu, đường đèo: xác nhận loại xe khi báo giá"],
    constraints=["Tuyến đường dài qua đèo: hàng nặng, quá khổ cần báo trước để chọn xe và phương án chằng buộc"],
    packing_notes=[MACHINE, FURNITURE, "Đi đường dài, nhiều đèo dốc: chèn kín, chằng chắc, không xếp hàng nặng lên hàng nhẹ."],
    faq=[{"q": "Tây Nguyên có nằm trong tuyến miền Trung không?", "a": "Có. Sau sắp xếp năm 2025, các tỉnh Tây Nguyên cũ thuộc Gia Lai, Đắk Lắk, Lâm Đồng, Quảng Ngãi. Bạn gửi địa chỉ, chúng tôi xác nhận lịch xe."},
         {"q": "Có giao ở nhiều tỉnh miền Trung trên một chuyến không?", "a": "Có thể với các điểm nằm trên cùng hướng đi. Chúng tôi sắp lịch và báo giá cho cả chuyến."}],
),
"mien-trung__ho-chi-minh": dict(
    service_types=["nguyen-chuyen", "hang-ghep"],
    summary="Chiều từ các tỉnh miền Trung vào TP. Hồ Chí Minh: lấy hàng tận nơi tại nhà máy, kho, cửa hàng ở miền Trung và giao tận nơi trong TP. Hồ Chí Minh. Phù hợp hàng thành phẩm, nội thất, hàng khô.",
    pickup_areas=["Các tỉnh, thành miền Trung và Tây Nguyên cũ: lấy tận nơi", "Điểm lấy hàng vùng sâu: báo trước để hẹn xe"],
    delivery_areas=HCM_DELIVERY,
    constraints=["Hàng gỗ, nội thất từ xưởng: cần đóng gói trước khi xe đến để bốc xếp nhanh"],
    packing_notes=[FURNITURE, "Đồ gỗ thành phẩm: bọc màng PE và bìa carton góc, ghi chiều đặt hàng."],
    faq=[{"q": "Xưởng gỗ của tôi ở miền Trung, chở nội thất vào TP.HCM được không?", "a": "Được. Bạn gửi số lượng, kích thước sản phẩm; chúng tôi chọn xe và hướng dẫn đóng gói trước khi lấy hàng."},
         {"q": "Có nhận hàng ghép từ miền Trung vào TP.HCM không?", "a": "Có, với lô nhỏ. Chúng tôi báo lịch xe ghép phù hợp với điểm lấy của bạn."}],
),
}

out = "src/content/routes"
for f in os.listdir(out):
    if f.endswith(".demo.json"):
        os.unlink(os.path.join(out, f))
for key, data in routes.items():
    o, d = key.split("__")
    doc = {"origin_id": o, "destination_id": d, **data, **COMMON}
    with open(os.path.join(out, key + ".json"), "w", encoding="utf-8") as fh:
        json.dump(doc, fh, ensure_ascii=False, indent=1)
        fh.write("\n")
print(len(routes), "routes written")
