// Shared Socket.IO event names & game phase constants

export const EVENTS = {
  // Room & lobby
  CREATE_ROOM: 'room:create',
  JOIN_ROOM: 'room:join',
  REJOIN_ROOM: 'room:rejoin',
  UPDATE_PLAYER: 'room:update_player',
  ADD_BOT: 'room:add_bot',
  REMOVE_BOT: 'room:remove_bot',
  UPDATE_BOARD_CONFIG: 'room:update_board_config',
  START_GAME: 'room:start_game',

  // In-game actions
  ROLL_DICE: 'game:roll_dice',
  BUY_PROPERTY: 'game:buy_property',
  DECLINE_BUY: 'game:decline_buy', // Starts auction!
  AUCTION_BID: 'game:auction_bid',
  AUCTION_PASS: 'game:auction_pass',
  BUILD_HOUSE: 'game:build_house',
  SELL_HOUSE: 'game:sell_house',
  MORTGAGE_TOGGLE: 'game:mortgage_toggle',
  USE_PERK: 'game:use_perk',
  PAY_BAIL: 'game:pay_bail',
  END_TURN: 'game:end_turn',
  DECLARE_BANKRUPTCY: 'game:declare_bankruptcy',

  // Trades
  PROPOSE_TRADE: 'trade:propose',
  RESPOND_TRADE: 'trade:respond',

  // Chat / quick reactions
  SEND_CHAT: 'chat:send',
  SEND_EMOTE: 'chat:emote',

  // Server -> Client broadcasts
  STATE_SYNC: 'state:sync',
  GAME_EVENT: 'game:event', // Triggers 3D animations / SFX / popups
  ERROR: 'server:error',
};

export const PHASES = {
  LOBBY: 'lobby',
  WAITING_ROLL: 'waiting_roll',
  BUY_DECISION: 'buy_decision',
  AUCTION: 'auction',
  TURN_ACTIONS: 'turn_actions', // Can build, trade, use perks, or end turn
  GAME_OVER: 'game_over',
};
