export const solMint = 'So11111111111111111111111111111111111111112';
export const usdcMint = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

const base58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function validMint(value) {
  if (typeof value !== 'string' || value.length < 32 || value.length > 44) return false;
  let number = 0n;
  for (const char of value) {
    const digit = base58.indexOf(char);
    if (digit < 0) return false;
    number = number * 58n + BigInt(digit);
  }
  const leading = value.match(/^1*/)[0].length;
  const bytes = number === 0n ? 0 : Math.ceil(number.toString(16).length / 2);
  return leading + bytes === 32;
}

export function phantomSwapUrl(sell, buy) {
  if (!validMint(sell) || !validMint(buy)) throw new Error('Gib für beide Token eine gültige Solana-Mint-Adresse ein.');
  if (sell === buy) throw new Error('Wähle zwei verschiedene Token.');
  const url = new URL('https://phantom.com/ul/v1/swap/');
  if (buy !== solMint) url.searchParams.set('buy', 'solana:101/address:' + buy);
  if (sell !== solMint) url.searchParams.set('sell', 'solana:101/address:' + sell);
  return url.href;
}
