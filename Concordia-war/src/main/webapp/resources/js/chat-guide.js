const topics = {
  member: [
    [
      /voucher|redeem|doi xu|doi qua/,
      'How do I redeem coins?',
      'Check cost, stock and expiry in Redeem. Confirm your choice and find the code under My vouchers.',
      'Xem chi phí, số lượng và hạn dùng trong Redeem. Xác nhận đổi rồi mở My vouchers để lấy mã.',
      'Redeem',
      'store',
    ],
    [
      /coin|reward|diem danh|\bxu\b|mini.?game|tro choi|streak/,
      'How do I earn coins?',
      'Check in daily or play Lucky Wheel, Millionaire and Crossword. Each game counts once per Vietnam day, even at zero.',
      'Điểm danh mỗi ngày hoặc chơi vòng quay, Millionaire và ô chữ. Mỗi trò tính lượt hoàn thành đầu tiên trong ngày theo giờ Việt Nam, kể cả khi được 0 xu.',
      'Earn coins',
      'games',
    ],
    [
      /host|creat|organiz|to chuc|tao su kien/,
      'How can I host an event?',
      'Sign in as a Member, choose Create Event and add the venue, schedule and ticket type. Paid listings require verification and review.',
      'Đăng nhập bằng tài khoản Member, chọn Create Event rồi nhập địa điểm, lịch và loại vé. Sự kiện bán vé cần xác minh và xét duyệt.',
      'Create event',
      'create',
    ],
    [
      /refund|cancel|hoan tien|huy ve/,
      'Can I cancel a ticket?',
      'Before admission and before the start, buyers can review cancellation terms in My tickets. For disputes use My cases.',
      'Trước giờ bắt đầu và khi chưa vào cửa, người mua có thể xem điều kiện hủy trong My tickets. Khiếu nại ở My cases.',
      'My tickets',
      'tickets',
    ],
    [
      /ticket|ma qr|ve cua toi|dat ve/,
      'Where are my tickets?',
      'Select the date in My tickets. Holders can open a confirmed ticket for the admission QR.',
      'Chọn ngày ở My tickets. Người giữ vé có thể mở vé đã xác nhận để xem mã QR.',
      'My tickets',
      'tickets',
    ],
  ],
  moderator: [
    [
      /categor|danh muc/,
      'How do I manage categories?',
      'Add or retire a category in Event categories. Existing listings keep their assigned category.',
      'Thêm hoặc ngừng sử dụng danh mục trong Event categories. Sự kiện cũ giữ danh mục đã gán.',
      'Event categories',
      'categories',
    ],
    [
      /game|wheel|odds|vong quay/,
      'How do I publish a game?',
      'Wheel odds must total 100%. Review every generated prompt and answer before publishing.',
      'Tổng xác suất vòng quay phải bằng 100%. Kiểm tra câu hỏi và đáp án trước khi phát hành.',
      'Game studio',
      'games',
    ],
    [
      /case|refund|dispute|khieu nai/,
      'How do I refer a dispute?',
      'Check evidence in Disputes and refer financial claims to Management.',
      'Kiểm tra bằng chứng trong Disputes và chuyển yêu cầu tài chính cho Management.',
      'Disputes',
      'cases',
    ],
  ],
  admin: [
    [
      /fee|polic|chinh sach/,
      'How do fee changes work?',
      'Create a policy version with a future effective date and reason. Locked terms stay unchanged.',
      'Tạo phiên bản chính sách có ngày hiệu lực trong tương lai và lý do. Điều khoản đã chốt được giữ nguyên.',
      'Platform policies',
      'policies',
    ],
    [
      /reserve|refund|hoan tien|quy/,
      'How do I fund the refund reserve?',
      'Review available funds in Refund queue and confirm the transfer. Funding alone does not settle a claim.',
      'Kiểm tra số dư trong Refund queue rồi xác nhận chuyển quỹ. Nạp quỹ không tự động hoàn tiền.',
      'Refund queue',
      'refunds',
    ],
    [
      /account|tai khoan/,
      'Where can I manage accounts?',
      'Use Accounts to review members and invite moderators.',
      'Vào Accounts để kiểm tra thành viên và mời Moderator.',
      'Accounts',
      'accounts',
    ],
  ],
};
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
export function guide(role, events) {
  const section = role === 'guest' ? 'member' : role;
  const list = topics[section];
  const suggestions =
    role === 'guest'
      ? ['What events are coming up?', list[2][1], list[1][1]]
      : list.slice(0, 3).map((t) => t[1]);
  const matches = (text) => {
    const words = norm(text).match(/[\p{L}\d]+/gu) || [];
    return words.length
      ? events.filter((e) => words.every((w) => norm(e.name + ' ' + e.terms).includes(w))).slice(0, 4)
      : [];
  };
  function answer(question, previous) {
    const q = norm(question),
      vi = /[à-ÿăđĩũơưạ-ỹ]/i.test(question) || /\b(toi|su kien|chao|lam sao|kiem xu|doi qua)\b/.test(q);
    const topic =
      list.find((t) => t[0].test(q)) ||
      (/where|how|that|o dau|the nao/.test(q) && list.find((t) => t[5] === previous));
    if (topic)
      return {
        topic: topic[5],
        text: topic[vi ? 3 : 2],
        link: { label: topic[4], path: section + '/' + topic[5] },
      };
    const picks = matches(
      question.replace(/show me|tell me about|find|events?|sự kiện|cho tôi xem|tìm/gi, ' '),
    );
    if (picks.length || /event|su kien|upcoming|discover/.test(q)) {
      const items = (picks.length ? picks : events).slice(0, 3);
      return {
        text: items.length
          ? vi
            ? 'Mở sự kiện để xem thời gian, địa điểm và thông tin vé.'
            : 'Open a listing to check dates, venues and tickets.'
          : vi
            ? 'Chưa có lịch công khai.'
            : 'There are no public listings right now.',
        events: items.map((e) => e.name),
        link: { path: 'member/discover', label: 'Discover events' },
      };
    }
    return {
      text: vi
        ? 'Mình có thể hướng dẫn bạn sử dụng Concordia hoặc tìm sự kiện công khai. Bạn muốn hỏi về mục nào?'
        : 'I can help with Concordia or look up a public listing. Try a topic below or type an event name.',
      suggestions,
    };
  }
  return { suggestions, matches, answer, context: list.map((t) => t[2]).join('\n') };
}
