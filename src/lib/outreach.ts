// Soạn sẵn tin chào hàng để chủ doanh nghiệp xem, sửa và TỰ GỬI. Hệ thống không bao giờ tự gửi.
// Giọng thương hiệu: công ty là đơn vị vận chuyển (xem tests/unit/brand-voice.test.ts).
// Chỉ dùng thông tin đã xác nhận trong config/company.json; không nêu giá, số xe, thời gian chạy.
import company from '../../config/company.json';
import { INDUSTRIES } from './prospecting';

export interface Draft { channel: string; when: string; subject?: string; text: string }

const ROUTES = 'TP.HCM đi miền Tây, miền Trung, Hà Nội, Hưng Yên, Phú Thọ (Vĩnh Phúc cũ) và chiều ngược lại, cả nội và ngoại thành TP.HCM';
const PROMISE = 'nhận hàng tận nơi, báo giá rõ ràng trước khi chạy, một người phụ trách theo chuyến và chịu trách nhiệm đến khi giao xong';
const SENDER = '[tên người gửi]';
const extras = () => [company.vatInvoice ? 'có hóa đơn VAT' : '', company.contract ? 'có hợp đồng' : ''].filter(Boolean).join(', ');
/** Giúp khách tự kiểm chứng (chống nghi lừa đảo): website + mã số thuế tra cứu được. */
const VERIFY = [company.domain ? `website ${company.domain}` : '', company.taxId ? `mã số thuế ${company.taxId}` : ''].filter(Boolean).join(', ');
const VERIFY_LINE = VERIFY ? `Anh/chị có thể kiểm tra thông tin công ty qua ${VERIFY} trước khi làm việc.` : '';
const OPT_OUT = 'Nếu bên mình không có nhu cầu, anh/chị nhắn "không" giúp em, bên em sẽ không liên hệ thêm.';

const CARGO_BY_INDUSTRY: Record<string, string> = {
  'may-moc': 'máy móc, thiết bị',
  'noi-that': 'hàng nội thất, đồ gia dụng',
  'san-xuat': 'thành phẩm và nguyên vật liệu của xưởng',
  'phan-phoi': 'hàng đi đại lý, cửa hàng các tỉnh',
  xnk: 'hàng từ kho đi các tỉnh',
  'vat-lieu': 'hàng khô, vật tư đóng kiện',
  'thuong-mai': 'hàng hóa',
  khac: 'hàng hóa',
};

function signature() {
  return [`${SENDER} – ${company.brand}`, `ĐT/Zalo: ${company.phoneDisplay}${company.phone2Display ? ' · ' + company.phone2Display : ''}`, company.email ? `Email: ${company.email}` : '', company.domain ? `Website: https://${company.domain}` : '']
    .filter(Boolean).join('\n');
}

/** Ba bản nháp cho một doanh nghiệp tiềm năng: gọi điện, Zalo/tin nhắn, email.
 *  Giọng mềm (chủ DN chọn 08/12/2026): đa số doanh nghiệp đã có xe hoặc đơn vị vận chuyển quen,
 *  nên không mời "đổi", chỉ xin được tham khảo nếu chưa có, hoặc lưu số làm phương án dự phòng. */
export function prospectDrafts(p: { name: string; industry: string }): Draft[] {
  const cargo = CARGO_BY_INDUSTRY[p.industry] || CARGO_BY_INDUSTRY.khac;
  const ex = extras();
  const BACKUP = 'những lúc hàng gấp, mùa cao điểm thiếu xe, hoặc tuyến chưa có người chở';
  return [
    {
      channel: 'Gọi điện',
      when: 'Chỉ gọi 8:00 – 17:00, tối đa 1 cuộc/ngày. Khách nói không cần thì bấm "Không liên hệ nữa".',
      text: [
        `Chào anh/chị, em là ${SENDER} ở ${company.brand}, đơn vị vận chuyển hàng hóa tại TP.HCM. Em xin phép làm phiền anh/chị một phút thôi ạ.`,
        `Em đoán bên ${p.name} chắc đã có xe hoặc đơn vị vận chuyển quen rồi. Em gọi không phải để mời đổi, chỉ xin gửi thông tin bên em để anh/chị lưu lại, phòng khi cần thêm xe vào ${BACKUP}.`,
        `Bên em chở ${cargo} tuyến ${ROUTES}, nguyên chuyến hoặc hàng ghép${ex ? ', ' + ex : ''}.`,
        `Anh/chị cho em xin Zalo hoặc email của người phụ trách giao nhận để em gửi thông tin công ty được không ạ?`,
        ...(VERIFY ? [`(Nếu khách nghi ngờ) Dạ anh/chị cứ kiểm tra bên em qua ${VERIFY}; em gửi thông tin qua email để anh/chị xem trước, không cần trả lời ngay ạ.`] : []),
        `(Nếu chưa có nhu cầu) Dạ vâng, em cảm ơn anh/chị. Em xin phép không làm phiền thêm; khi nào cần xe anh/chị gọi ${company.phoneDisplay} giúp em.`,
      ].join('\n'),
    },
    {
      channel: 'Zalo / tin nhắn',
      when: 'Chỉ nhắn 7:00 – 22:00, gửi một lần. Không trả lời thì không nhắn tiếp.',
      text: [
        `Chào anh/chị bên ${p.name}, em là ${SENDER} – ${company.brand}, đơn vị vận chuyển hàng hóa tại TP.HCM.`,
        `Nếu bên mình chưa có đơn vị chở ${cargo} ổn định, anh/chị tham khảo bên em nhé. Còn nếu đã có rồi, anh/chị lưu giúp em số này làm phương án dự phòng cho ${BACKUP}.`,
        `Bên em chạy tuyến ${ROUTES}: ${PROMISE}${ex ? ', ' + ex : ''}.`,
        `Khi cần, anh/chị nhắn em qua số này hoặc gọi ${company.phoneDisplay}, em báo giá ngay.`,
        VERIFY_LINE,
        OPT_OUT,
        'Em cảm ơn anh/chị!',
      ].filter(Boolean).join('\n'),
    },
    {
      channel: 'Email',
      when: 'Gửi một lần tới email công khai của doanh nghiệp, không gửi hàng loạt.',
      subject: `Thêm một phương án vận chuyển ${cargo} cho Quý công ty – ${company.brand}`,
      text: [
        /^(công ty|cty|doanh nghiệp|nhà máy|xí nghiệp|tập đoàn)\b/i.test(p.name) ? `Kính gửi ${p.name},` : `Kính gửi Quý công ty ${p.name},`,
        '',
        `${company.brand} là đơn vị vận chuyển hàng hóa tại TP.HCM. Chúng tôi hiểu nhiều doanh nghiệp đã có xe riêng hoặc đơn vị vận chuyển quen, nên thư này không nhằm đề nghị Quý công ty thay đổi.`,
        `Nếu Quý công ty chưa có đơn vị vận chuyển ổn định cho ${cargo}, rất mong được Quý công ty tham khảo. Nếu đã có, xin Quý công ty lưu lại thông tin bên dưới làm phương án dự phòng cho ${BACKUP}.`,
        `Chúng tôi nhận chở ${cargo} tuyến ${ROUTES}, nguyên chuyến hoặc hàng ghép. Cách chúng tôi làm việc: ${PROMISE}${ex ? '; ' + ex : ''}.`,
        `Khi cần, Quý công ty chỉ cần gửi điểm lấy, điểm giao, loại hàng, khối lượng và ngày cần lấy; chúng tôi sẽ báo giá cụ thể.`,
        VERIFY ? `Quý công ty có thể kiểm tra thông tin của chúng tôi qua ${VERIFY}.` : '',
        '',
        'Nếu Quý công ty không muốn nhận thêm thư từ chúng tôi, chỉ cần trả lời "không", chúng tôi sẽ ngừng liên hệ.',
        '',
        'Trân trọng,',
        signature(),
        company.legalName ? `${company.legalName}${company.taxId ? ' · MST ' + company.taxId : ''}` : '',
        company.address || '',
      ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n').trim(),
    },
  ];
}

/** Hai bản nháp trả lời người đăng tin cần xe (họ đã hỏi công khai). */
export function postDrafts(p: { route?: string | null }): Draft[] {
  const route = p.route ? `tuyến ${p.route}` : 'tuyến này';
  const ask = 'Anh/chị cho em xin điểm lấy, điểm giao, loại hàng, khối lượng (hoặc kích thước) và ngày cần lấy hàng để em báo giá rõ ràng ạ.';
  return [
    {
      channel: 'Bình luận dưới bài',
      when: 'Trả lời ngắn, đúng nội quy của nhóm/trang. Không dán cùng một nội dung vào nhiều bài.',
      text: `Chào anh/chị, ${company.brand} nhận chở ${route} ạ. ${ask} Gọi/Zalo: ${company.phoneDisplay}.`,
    },
    {
      channel: 'Nhắn riêng (Zalo / Messenger)',
      when: 'Chỉ nhắn khi bài đăng có để số/kênh liên hệ. Nhắn một lần.',
      text: [
        `Chào anh/chị, em là ${SENDER} – ${company.brand}. Em thấy anh/chị đang cần xe ${route}.`,
        `Bên em ${PROMISE}${extras() ? ', ' + extras() : ''}.`,
        ask,
        `ĐT/Zalo: ${company.phoneDisplay}.`,
      ].join('\n'),
    },
  ];
}

export const industryLabel = (k: string) => (INDUSTRIES[k] || INDUSTRIES.khac).label;
