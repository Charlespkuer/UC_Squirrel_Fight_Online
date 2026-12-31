  // 原版《松鼠数据表》§商店 有这一条，但 APK 的 `propMap` 里没有 id 87。
  // 联机版的村庄「征战」报名要扣 1 个征战令，所以必须补进字典 —— 不补的话
  const CAMPAIGN_TICKET_ID = 87;
  function registerCampaignTicket() {
    const map = window.propMap;
    if (!map || typeof map.put !== 'function' || typeof map.getValue !== 'function') return 0;
    if (map.getValue(CAMPAIGN_TICKET_ID)) return 0;
    map.put(String(CAMPAIGN_TICKET_ID), [
      String(CAMPAIGN_TICKET_ID), '征战令',
      '村庄「征战」报名门票。道具商店每天 200 金松果限购 1 个；每日礼包周五 / 周六 / 周日各送 1 个；魔法袋 17% 开出 1～2 个。',
      '200', 'true', '1',
    ]);
    return 1;
  }
  registerCampaignTicket();
