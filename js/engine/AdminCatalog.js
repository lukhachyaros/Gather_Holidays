/**
 * Admin Authentication & Command Catalog extracted from game.js.
 */
export const ADMIN_SECRET_KEY = 'grinding shit';

export function isAdminVerified() {
  try {
    return localStorage.getItem('gh_admin_verified') === 'true';
  } catch {
    return false;
  }
}

export function verifyAdminPassword(pass, onVerified = null) {
  const p = (pass || '').trim().toLowerCase();
  if (p === ADMIN_SECRET_KEY) {
    try {
      localStorage.setItem('gh_admin_verified', 'true');
    } catch {}
    onVerified?.();
    return true;
  }
  return false;
}

export const ADMIN_COMMAND_CATALOG = [
  // 1. Quản lý người chơi
  { cmd: ':kick', usage: ':kick <tên>', desc: 'Đuổi người chơi ra khỏi phòng' },
  { cmd: ':ban', usage: ':ban <tên>', desc: 'Cấm người chơi vào lại phòng' },
  { cmd: ':unban', usage: ':unban <tên>', desc: 'Gỡ lệnh cấm cho người chơi' },
  { cmd: ':mute', usage: ':mute <tên>', desc: 'Cấm chat người chơi' },
  { cmd: ':unmute', usage: ':unmute <tên>', desc: 'Gỡ cấm chat' },
  { cmd: ':jail', usage: ':jail <tên>', desc: 'Nhốt người chơi vào lồng giam' },
  { cmd: ':unjail', usage: ':unjail <tên>', desc: 'Thả tự do khỏi lồng giam' },
  { cmd: ':freeze', usage: ':freeze <tên>', desc: 'Đóng băng bất động' },
  { cmd: ':thaw', usage: ':thaw <tên>', desc: 'Rã đông, di chuyển lại' },
  { cmd: ':god', usage: ':god', desc: 'Bật chế độ bất tử (God Mode)' },
  { cmd: ':ungod', usage: ':ungod', desc: 'Tắt chế độ bất tử' },
  { cmd: ':kill', usage: ':kill <tên>', desc: 'Hạ gục người chơi (0 HP)' },
  { cmd: ':respawn', usage: ':respawn <tên>', desc: 'Hồi sinh về điểm xuất phát' },
  { cmd: ':bring', usage: ':bring <tên>', desc: 'Kéo người chơi lại gần mình' },
  { cmd: ':to', usage: ':to <tên>', desc: 'Dịch chuyển mình tới người chơi' },
  { cmd: ':tp', usage: ':tp <tên1> <tên2>', desc: 'Dịch chuyển người 1 tới người 2' },

  // 2. Nhân vật & Xây dựng
  { cmd: ':speed', usage: ':speed <hệ số>', desc: 'Tốc độ chạy (mặc định 1.0, vd :speed 5)' },
  { cmd: ':jp', usage: ':jp <lực>', desc: 'Lực nhảy cao (mặc định 8.2, vd :jp 18)' },
  { cmd: ':fly', usage: ':fly', desc: 'Bật chế độ bay tự do (Space bay, Shift hạ)' },
  { cmd: ':unfly', usage: ':unfly', desc: 'Tắt chế độ bay' },
  { cmd: ':noclip', usage: ':noclip', desc: 'Đi xuyên qua tất cả các bức tường' },
  { cmd: ':clip', usage: ':clip', desc: 'Tắt đi xuyên tường (bật lại va chạm)' },
  { cmd: ':invisible', usage: ':invisible', desc: 'Tàng hình hoàn toàn' },
  { cmd: ':visible', usage: ':visible', desc: 'Hiện hình trở lại' },
  { cmd: ':size', usage: ':size <hệ số>', desc: 'Phóng to/thu nhỏ nhân vật (vd :size 3)' },
  { cmd: ':giant', usage: ':giant <tên>', desc: 'Hóa người khổng lồ 3.5x' },
  { cmd: ':tiny', usage: ':tiny <tên>', desc: 'Hóa người tí hon 0.35x' },
  { cmd: ':golden', usage: ':golden <tên>', desc: 'Hóa Tượng Vàng Midas lấp lánh' },
  { cmd: ':ghost', usage: ':ghost <tên>', desc: 'Hóa Hồn Ma trong suốt bồng bềnh' },
  { cmd: ':rainbow', usage: ':rainbow <tên>', desc: 'Hào quang cầu vồng RGB rực rỡ' },
  { cmd: ':btools', usage: ':btools', desc: 'Bật/tắt công cụ xây dựng khối 3D Roblox' },
  { cmd: ':build', usage: ':build', desc: 'Bật công cụ xây dựng khối 3D Roblox' },

  // 3. Thế giới & Môi trường
  { cmd: ':time', usage: ':time <day|night>', desc: 'Đổi thời gian ngày hoặc đêm' },
  { cmd: ':gravity', usage: ':gravity <số>', desc: 'Đổi trọng lực (mặc định 20, vd :gravity 5)' },
  { cmd: ':gravityflip', usage: ':gravityflip', desc: 'Đảo ngược trọng lực lộn ngược lên trần' },
  { cmd: ':matrix', usage: ':matrix', desc: 'Slow-Motion làm chậm thời gian 5 giây' },
  { cmd: ':blackhole', usage: ':blackhole', desc: 'Hố đen vũ trụ hút xoáy toàn bộ server' },
  { cmd: ':confetti', usage: ':confetti', desc: 'Bắn pháo hoa giấy kim tuyến cầu vồng' },
  { cmd: ':sm', usage: ':sm <nội dung>', desc: 'Gửi biểu ngữ thông báo lớn toàn phòng' },
  { cmd: ':shutdown', usage: ':shutdown', desc: 'Đóng phòng ngay lập tức' },

  // 4. Hỗn loạn & Troll
  { cmd: ':casino', usage: ':casino', desc: 'Dịch chuyển tức thời vào Mật Thất Casino & Pub Hoàng Gia' },
  { cmd: ':speakeasy', usage: ':speakeasy', desc: 'Dịch chuyển tức thời vào Mật Thất Casino & Pub Hoàng Gia' },
  { cmd: ':dinnerbone', usage: ':dinnerbone <tên>', desc: 'Lật ngược 180 độ đầu dưới đất chân trên trời (Minecraft)' },
  { cmd: ':clone', usage: ':clone <tên>', desc: 'Triệu hồi 10 phân thân chạy đuổi theo đè bẹp mục tiêu' },
  { cmd: ':guillotine', usage: ':guillotine <tên>', desc: 'Thả máy chém rơi từ trời giáng xuống chặt bay đầu Lego pop' },
  { cmd: ':laser', usage: ':laser <tên>', desc: 'Bắn chùm tia laser hủy diệt từ trời giáng xuống' },
  { cmd: ':tornado', usage: ':tornado <tên>', desc: 'Lốc xoáy hất tung người chơi lên trời' },
  { cmd: ':summon', usage: ':summon <bat|zombie|dog|creeper|ghost> <tên>', desc: 'Thả quái vật săn đuổi cắn mất máu về 0 HP' },
  { cmd: ':attack', usage: ':attack <tên>', desc: 'Điều khiển quái vật cắn cạn máu mục tiêu' },
  { cmd: ':headless', usage: ':headless <tên>', desc: 'Tháo bay đầu của người chơi rớt Lego' },
  { cmd: ':disarm', usage: ':disarm <tên>', desc: 'Tháo mất 2 cánh tay' },
  { cmd: ':amputate', usage: ':amputate <tên>', desc: 'Tháo rụng tứ chi' },
  { cmd: ':lego', usage: ':lego <tên>', desc: 'Nổ tung cơ thể thành các khối Lego rời rạc' },
  { cmd: ':rearm', usage: ':rearm <tên>', desc: 'Lắp ráp lại tứ chi nguyên vẹn' },
  { cmd: ':heal', usage: ':heal <tên>', desc: 'Hồi phục máu và rửa sạch vết cà chua' },
  { cmd: ':spin', usage: ':spin <tên>', desc: 'Làm người chơi xoay mòng mòng chóng mặt' },
  { cmd: ':spinall', usage: ':spinall', desc: 'Làm toàn bộ server xoay tít mù' },
  { cmd: ':disco', usage: ':disco', desc: 'Bật/tắt sàn nhảy Disco lung linh' },
  { cmd: ':earthquake', usage: ':earthquake', desc: 'Kích hoạt động đất rung chuyển màn hình' },
  { cmd: ':nuke', usage: ':nuke', desc: 'Kích nổ bom hạt nhân chói lóa' },
  { cmd: ':rocket', usage: ':rocket <tên>', desc: 'Bắn bay vút lên trời như tên lửa' },
  { cmd: ':slap', usage: ':slap <tên>', desc: 'Tát bay người chơi kèm ném cà chua' },
  { cmd: ':danceall', usage: ':danceall', desc: 'Bắt toàn bộ server cùng nhảy múa' },
  { cmd: ':flex', usage: ':flex [tên]', desc: 'Flex cơ bắp đồng bộ (chỉ hiệu ứng)' },
  { cmd: ':flexall', usage: ':flexall', desc: 'Cho toàn server cùng flex cơ bắp' },
  { cmd: ':clown', usage: ':clown <tên>', desc: 'Đội mũ bí ngô hề hước' },
  { cmd: ':fire', usage: ':fire <tên>', desc: 'Gắn lửa bốc cháy bập bùng' },
  { cmd: ':blind', usage: ':blind <tên>', desc: 'Làm tối đen màn hình mục tiêu' },
  { cmd: ':unblind', usage: ':unblind <tên>', desc: 'Gỡ tối đen màn hình mục tiêu' },
  { cmd: ':blindall', usage: ':blindall', desc: 'Làm tối đen màn hình toàn server' },
  { cmd: ':truonggiang', usage: ':truonggiang [tên]', desc: 'Thả Khối Slime Trường Giang 6 mặt nhảy tâng tâng rượt đuổi troll' },
  { cmd: ':untruonggiang', usage: ':untruonggiang', desc: 'Thu hồi Khối Slime Trường Giang' },
  { cmd: ':chips', usage: ':chips <số>', desc: 'Tự cấp thêm xu cờ bạc vào ví' },

  // 5. Khôi phục & Reset
  { cmd: ':reset', usage: ':reset', desc: 'Khôi phục mọi hiệu ứng troll & cơ thể về mặc định' },
  { cmd: ':resetall', usage: ':resetall', desc: 'Khôi phục mọi hiệu ứng troll & cơ thể về mặc định' },
  { cmd: ':clean', usage: ':clean', desc: 'Dọn sạch khối xây dựng và hiệu ứng' },
  { cmd: ':resetchips', usage: ':resetchips', desc: 'Đặt lại số xu cờ bạc về 0' },
  { cmd: ':clearhistory', usage: ':clearhistory', desc: 'Xóa hồi chiêu 10 phút của mã code' },
  { cmd: ':clearmap', usage: ':clearmap', desc: 'Dọn dẹp thiệp và đồ trang trí trên sàn' },
];
