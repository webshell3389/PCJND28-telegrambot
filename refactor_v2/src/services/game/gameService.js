import pool from '../config/database.js';

/**
 * Game result calculation utilities
 */
export class GameResultCalculator {
  /**
   * Calculate game result based on three numbers
   * @param {number} a - First number
   * @param {number} b - Second number
   * @param {number} c - Third number
   * @returns {Object} Result object with all calculated properties
   */
  static calculate(a, b, c) {
    const value = a + b + c;
    
    // Check for special patterns
    const isBaozi = (a === b && b === c);
    const isShunzi = this.checkShunzi(a, b, c);
    const isDuizi = (a === b && b !== c) || (b === c && c !== a) || (a === c && c !== b);
    
    // Determine big/small
    const isBig = value > 13;
    const isSmall = value <= 13;
    
    // Determine odd/even
    const isOdd = value % 2 === 1;
    const isEven = value % 2 === 0;
    
    // Determine extreme values
    const isJiXiao = value <= 5;
    const isJiDa = value >= 22;
    
    // Special case: 13 or 14 returns bet amount
    const isSpecialReturn = (value === 13 || value === 14 || isShunzi || isDuizi || isBaozi);
    
    return {
      numbers: [a, b, c],
      sum: value,
      isBaozi,
      isShunzi,
      isDuizi,
      isBig,
      isSmall,
      isOdd,
      isEven,
      isJiXiao,
      isJiDa,
      isSpecialReturn,
      type: this.getResultType(isBig, isSmall, isOdd, isEven, isBaozi, isShunzi, isDuizi, isJiXiao, isJiDa)
    };
  }
  
  /**
   * Check if three numbers form a sequence (shunzi)
   */
  static checkShunzi(a, b, c) {
    const nums = [a, b, c].sort((x, y) => x - y);
    
    // Normal sequences
    if (nums[1] - nums[0] === 1 && nums[2] - nums[1] === 1) {
      return true;
    }
    
    // Special sequences involving 0, 1, 9
    const sortedStr = nums.join('');
    const specialSequences = ['019', '089'];
    
    return specialSequences.includes(sortedStr);
  }
  
  /**
   * Get result type string
   */
  static getResultType(isBig, isSmall, isOdd, isEven, isBaozi, isShunzi, isDuizi, isJiXiao, isJiDa) {
    const types = [];
    if (isBig) types.push('big');
    if (isSmall) types.push('small');
    if (isOdd) types.push('odd');
    if (isEven) types.push('even');
    if (isBaozi) types.push('baozi');
    if (isShunzi) types.push('shunzi');
    if (isDuizi) types.push('duizi');
    if (isJiXiao) types.push('jixiao');
    if (isJiDa) types.push('jida');
    return types;
  }
  
  /**
   * Get payout multiplier for a bet type
   */
  static getPayoutMultiplier(betType, number = null) {
    const multipliers = {
      '大': 2.8,
      '小': 2.8,
      '单': 2.8,
      '双': 2.8,
      '大单': 6,
      '小单': 6,
      '大双': 6,
      '小双': 6,
      '极大': 12,
      '极小': 12,
      '豹子': 60,
      '顺子': 12,
      '对子': 3,
      '龙': 2.92,
      '虎': 2.92,
      '豹': 2.92
    };
    
    // Number bets (0-27)
    if (betType === 'number' && number !== null) {
      const numberOdds = {
        0: 500, 27: 500,
        1: 128, 26: 128,
        2: 98, 25: 98,
        3: 58, 24: 58,
        4: 48, 23: 48,
        5: 38, 22: 38,
        6: 28, 21: 28,
        7: 18, 20: 18,
        8: 15, 19: 15,
        9: 15, 18: 15,
        10: 14, 17: 14,
        11: 13, 16: 13,
        12: 12, 15: 12,
        13: 11, 14: 11
      };
      return numberOdds[number] || 1;
    }
    
    return multipliers[betType] || 1;
  }
}

/**
 * Bet validation utilities
 */
export class BetValidator {
  static validateBetAmount(amount, minBet, maxBet) {
    if (isNaN(amount) || amount <= 0) {
      return { valid: false, error: 'Invalid amount' };
    }
    if (amount < minBet) {
      return { valid: false, error: `Minimum bet is ${minBet}` };
    }
    if (amount > maxBet) {
      return { valid: false, error: `Maximum bet is ${maxBet}` };
    }
    return { valid: true };
  }
  
  static validateBalance(balance, amount) {
    if (balance < amount) {
      return { valid: false, error: 'Insufficient balance' };
    }
    return { valid: true };
  }
  
  static parseBetCommand(text) {
    const bets = [];
    const parts = text.split(/\s+/);
    
    for (const part of parts) {
      const bet = this.parseSingleBet(part);
      if (bet) {
        bets.push(bet);
      }
    }
    
    return bets;
  }
  
  static parseSingleBet(text) {
    // Pattern: amount + betType (e.g., "1000 大", "大 1000", "押 5 点 100")
    const patterns = [
      /^(\d+)(大 | 小 | 单 | 双 | 大单 | 小单 | 大双 | 小双 | 极大 | 极小 | 豹子 | 顺子 | 对子)$/i,
      /^(大 | 小 | 单 | 双 | 大单 | 小单 | 大双 | 小双 | 极大 | 极小 | 豹子 | 顺子 | 对子)(\d+)$/i,
      /^押 (\d+) 点 (\d+)$/i,
      /^(\d+) 押 (\d+) 点$/i
    ];
    
    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match) {
        if (pattern.source.includes('押')) {
          return {
            type: 'number',
            number: parseInt(match[1]),
            amount: parseInt(match[2])
          };
        } else {
          return {
            type: match[1] || match[2],
            amount: parseInt(match[2] || match[1])
          };
        }
      }
    }
    
    return null;
  }
}

export default { GameResultCalculator, BetValidator };
