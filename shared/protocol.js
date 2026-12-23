// Shared Socket.IO event names & game phase constants (KAOSPOLY 3D v2)

export const EVENTS = {
  // Room & lobby
  CREATE_ROOM: 'room:create',
  JOIN_ROOM: 'room:join',
  REJOIN_ROOM: 'room:rejoin',
  UPDATE_PLAYER: 'room:update_player',
  ADD_BOT: 'room:add_bot',
  REMOVE_BOT: 'room:remove_bot',
  UPDATE_BOARD_CONFIG: 'room:update_board_config',
  UPDATE_RULES: 'room:update_rules',
  START_GAME: 'room:start_game',
  REMATCH: 'room:rematch',

  // Core turn actions
  ROLL_DICE: 'game:roll_dice',
  BUY_PROPERTY: 'game:buy_property', // Supports optional { buildLevel: 0..3 }
  DECLINE_BUY: 'game:decline_buy',
  HOSTILE_TAKEOVER: 'game:hostile_takeover',
  DECLINE_TAKEOVER: 'game:decline_takeover',
  BUILD_HOUSE: 'game:build_house',
  SELL_HOUSE: 'game:sell_house',
  MORTGAGE_TOGGLE: 'game:mortgage_toggle',
  USE_PERK: 'game:use_perk',
  PAY_BAIL: 'game:pay_bail',
  END_TURN: 'game:end_turn',
  DECLARE_BANKRUPTCY: 'game:declare_bankruptcy',

  // Rent Bluff System
  RENT_DEMAND: 'bluff:demand',       // { mode: 'normal' | 'double' }
  RENT_BLUFF_RESPOND: 'bluff:respond', // { action: 'pay' | 'call_bluff' }

  // Live & Sealed Auctions
  AUCTION_BID: 'game:auction_bid',
  AUCTION_PASS: 'game:auction_pass',
  SEALED_BID: 'auction:sealed_bid',       // { amount }
  SEALED_FAKE_BID: 'auction:fake_bid',    // { amount }

  // Trades
  PROPOSE_TRADE: 'trade:propose',
  RESPOND_TRADE: 'trade:respond',

  // Secret Treaties & Betrayal
  PROPOSE_TREATY: 'treaty:propose',
  RESPOND_TREATY: 'treaty:respond',
  BETRAY_TREATY: 'treaty:betray',
  REPAY_LOAN: 'treaty:repay_loan',

  // Joint Companies & Shares
  CREATE_COMPANY: 'company:create',
  COMPANY_BUY_SHARES: 'company:buy_shares',
  COMPANY_SELL_SHARES: 'company:sell_shares',
  COMPANY_BUY_PROPERTY: 'company:buy_property',
  COMPANY_BUILD: 'company:build',
  COMPANY_VOTE: 'company:vote',

  // Secret Bounties
  PLACE_BOUNTY: 'bounty:place',

  // Secret Public Vote
  CAST_VOTE: 'vote:cast',

  // Paylaş veya Çal (Split or Steal)
  SPLIT_STEAL_DECIDE: 'splitsteal:decide',
  SPLIT_STEAL_REACT: 'splitsteal:react',

  // Chat
  SEND_CHAT: 'chat:send',
  SEND_EMOTE: 'chat:emote',

  // Server -> Client broadcasts
  STATE_SYNC: 'state:sync',
  GAME_EVENT: 'game:event',
  ERROR: 'server:error',
};

export const PHASES = {
  LOBBY: 'lobby',
  WAITING_ROLL: 'waiting_roll',
  BUY_DECISION: 'buy_decision',
  TAKEOVER_DECISION: 'takeover_decision',
  RENT_DEMAND: 'rent_demand',
  RENT_BLUFF: 'rent_bluff',
  AUCTION: 'auction',
  SEALED_AUCTION: 'sealed_auction',
  SECRET_VOTE: 'secret_vote',
  SPLIT_OR_STEAL: 'split_or_steal',
  TURN_ACTIONS: 'turn_actions',
  GAME_OVER: 'game_over',
};
