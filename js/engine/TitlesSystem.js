/**
 * Player Titles Collection & Selection Dialog Controller.
 */
export const RAW_NAMETAGS = [
  'Báo thủ', 'Lọ Vương', 'Lụy em', 'Cờ đỏ', 'Cờ xanh', 'Cờ lê', 'Main Character',
  'Gaslighter', 'Trường Giang', 'Nô lệ deadline', 'Thần đèn', 'Em bé',
  'Faker', 'Boy 2 mái', 'Sơn Tung MTP', 'Hieuthuhai', 'J97', 'Donald Trump',
  'Charlie Kirk', 'Son', 'Hustlang Robber', 'Drake', 'Kendrick Lamar', 'Ri Đỗ',
  'Mười Gió', 'Spider Man', 'Ben 10', 'SpongeBob', 'NGƯỜI ĐẸP TRAI', 'GAY',
  'VF3', 'Phạm Nhật Vượng', 'SVBK', 'Rick Astley', 'Phùng Thanh Độ', 'Tú Sena',
  'Sweetie Fox', 'The Rock', 'John Cena', 'Yasuo', 'Allain', 'Boy Cô Đơn',
  'Elon Musk', '67', 'Tộc', 'Ngoo lớmmm!!!',
];

const TAG_COLORS = [
  '#f43f5e', '#ec4899', '#d946ef', '#a855f7', '#8b5cf6',
  '#6366f1', '#3b82f6', '#0ea5e9', '#06b6d4', '#14b8a6',
  '#10b981', '#22c55e', '#84cc16', '#eab308', '#f59e0b', '#f97316',
];

export function createTitlesController({
  $,
  getMe,
  getChips,
  isAdminVerified,
  openDialog,
  closeDialog,
  syncMyAppearance,
  toast,
}) {
  const TITLE_LIST = [
    {
      id: 'none',
      name: 'Ẩn danh hiệu',
      desc: 'Không hiển thị huy hiệu danh hiệu trên tên',
      color: '#94a3b8',
      condition: () => true,
    },
    {
      id: 'admin',
      name: '👑 ADMIN',
      desc: 'Đặc quyền Tối cao dành riêng cho Quản Trị Viên đã xác thực hệ thống',
      color: '#ef4444',
      condition: () => isAdminVerified(),
      lockMsg: 'Cần xác thực quyền Quản Trị Viên (Bấm phím [;] để kích hoạt)!',
    },
    {
      id: 'vuadoden',
      name: '👑 Vua Đỏ Đen',
      desc: 'Đạt danh hiệu huyền thoại khi trúng Jackpot ở cả 5 trò chơi tại Casino!',
      color: '#facc15',
      condition: () => {
        try {
          const history = JSON.parse(localStorage.getItem('gh_jackpot_wins') || '[]');
          return ['roulette', 'duck_derby', 'blackjack', 'slot_machine', 'plinko'].every((k) => history.includes(k));
        } catch {
          return false;
        }
      },
      lockMsg: 'Cần trúng Jackpot ở cả 5 trò Casino!',
    },
    {
      id: 'trieu_phu',
      name: '💎 Dân Chơi Triệu Phú',
      desc: 'Sở hữu từ 3,000 xu chips casino trở lên trong tài khoản!',
      color: '#38bdf8',
      condition: () => getChips() >= 3000,
      lockMsg: 'Cần tích lũy từ 3,000 xu chips casino!',
    },
    ...RAW_NAMETAGS.map((tag, idx) => {
      const isGay = tag.trim() === 'GAY';
      return {
        id: 'tag_' + idx,
        name: tag,
        desc: isGay ? '🌈 Danh hiệu cầu vồng Rainbow RGB 24/7 độc quyền lộng lẫy!' : `Danh hiệu cá tính: [${tag}]`,
        color: isGay ? 'rainbow' : TAG_COLORS[idx % TAG_COLORS.length],
        isGay,
        condition: () => true,
      };
    }),
  ];

  let currentSearch = '';

  function updateTitleUI() {
    const me = getMe();
    const t = me?.title || localStorage.getItem('gh_selected_title') || '';
    const lbl = $('statTitleLabel');
    if (lbl) lbl.textContent = t || 'Danh Hiệu';
    const btn = $('statTitleBtn');
    if (btn) {
      btn.title = t
        ? `Danh hiệu hiện tại: ${t} (Bấm để xem & đổi danh hiệu)`
        : 'Bộ Sưu Tập Danh Hiệu (Bấm để chọn danh hiệu)';
    }
  }

  function selectTitle(titleItem) {
    const chosenTitle = titleItem.id === 'none' ? '' : titleItem.name;
    const me = getMe();
    if (me) {
      me.title = chosenTitle;
      me.av?.setName(me.name, me.title, me.nametagStyle);
    }
    localStorage.setItem('gh_selected_title', chosenTitle);
    syncMyAppearance();
    updateTitleUI();
    toast(`👑 Bạn đã trang bị danh hiệu: [${chosenTitle || 'Không'}]`);
    closeDialog('dlgTitles');
  }

  function renderTitlesGrid() {
    const container = $('titlesGrid');
    if (!container) return;
    container.innerHTML = '';
    const me = getMe();
    const currentTitle = me?.title || localStorage.getItem('gh_selected_title') || '';

    const filtered = TITLE_LIST.filter((t) => {
      if (!currentSearch) return true;
      return (
        t.name.toLowerCase().includes(currentSearch) ||
        (t.desc && t.desc.toLowerCase().includes(currentSearch))
      );
    });

    if (filtered.length === 0) {
      container.innerHTML =
        '<div style="grid-column:1/-1;text-align:center;padding:24px;color:#94a3b8">Không tìm thấy danh hiệu phù hợp.</div>';
      return;
    }

    filtered.forEach((t) => {
      const isUnlocked = t.condition ? t.condition(me?.name) : true;
      const isEquipped = (t.id === 'none' && !currentTitle) || currentTitle === t.name;
      const card = document.createElement('div');
      const isGay = t.isGay || t.name === 'GAY';
      card.className = `title-card ${isEquipped ? 'selected' : ''} ${isGay ? 'rainbow-rgb-247' : ''}`;
      card.style.opacity = isUnlocked ? '1' : '0.45';
      if (!isGay) card.style.color = t.color === 'rainbow' ? '#f43f5e' : t.color || '#facc15';

      const nameEl = document.createElement('div');
      nameEl.style.cssText = 'font-size:13px;margin-bottom:2px';
      nameEl.textContent = t.name;
      const subEl = document.createElement('div');
      subEl.style.cssText = 'font-size:10px;opacity:0.8;font-weight:normal';
      subEl.textContent = isEquipped ? '✓ Đang mặc' : isUnlocked ? 'Nhấn để chọn' : '🔒 Khóa';
      card.append(nameEl, subEl);

      card.onclick = () => {
        if (!isUnlocked) {
          toast(`🔒 ${t.lockMsg || 'Danh hiệu này đang bị khóa!'}`);
          return;
        }
        selectTitle(t);
      };
      container.appendChild(card);
    });
  }

  function openTitlesDialog() {
    const searchInput = $('searchTitles');
    if (searchInput) {
      searchInput.value = '';
      currentSearch = '';
      searchInput.oninput = (e) => {
        currentSearch = (e.target.value || '').trim().toLowerCase();
        renderTitlesGrid();
      };
    }
    renderTitlesGrid();
    openDialog('dlgTitles');
  }

  return { openTitlesDialog, renderTitlesGrid, selectTitle, updateTitleUI };
}
