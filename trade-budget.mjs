import {solMint} from './phantom-swap.mjs';
import {toUnits} from './swap-quote.mjs';

export const budgetKey='unfeal.trade-budget.v1';

export function makeBudget(balance,budget,target){
  function amount(value,label){
    try { return BigInt(toUnits(value,9)); }
    catch { throw Error(label+' muss positiv sein und darf höchstens 9 Nachkommastellen haben.'); }
  }
  const available=amount(balance,'Das Guthaben');
  const limit=amount(budget,'Der Einsatz');
  const goal=amount(target,'Der Zielbetrag');
  if(limit>available) throw Error('Der Einsatz darf dein eingetragenes Guthaben nicht überschreiten.');
  if(goal<limit) throw Error('Der Zielbetrag muss mindestens so hoch wie der Einsatz sein.');
  return {balance:formatSOL(available),budget:formatSOL(limit),target:formatSOL(goal)};
}

export function formatSOL(units){
  const whole=units/1000000000n;
  const fraction=(units%1000000000n).toString().padStart(9,'0').replace(/0+$/,'');
  return whole+(fraction?','+fraction:'');
}

export function readBudget(){
  try {
    const saved=JSON.parse(localStorage.getItem(budgetKey));
    return saved?makeBudget(saved.balance,saved.budget,saved.target):null;
  } catch { return null; }
}

export function checkBudget(plan,inputMint,value){
  if(!plan||inputMint!==solMint) return;
  const amount=BigInt(toUnits(value,9));
  if(amount>BigInt(toUnits(plan.budget,9))) throw Error('Der Verkaufsbetrag überschreitet deinen Einsatz von '+plan.budget+' SOL.');
}
