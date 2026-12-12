import {solMint} from './phantom-swap.mjs';
import {toUnits} from './swap-quote.mjs';
import {budgetKey,checkBudget,formatSOL,makeBudget,readBudget} from './trade-budget.mjs';

const get=id=>document.getElementById(id);
const form=get('budget-form');
const balance=get('budget-balance');
const budget=get('budget-amount');
const target=get('budget-target');
const amount=get('quote-amount');
const sell=get('sell-mint');
const clear=get('budget-clear');
const status=get('budget-status');
let plan=readBudget();

export function validateTradeBudget(inputMint,value){
  checkBudget(plan,inputMint,value);
}

function setAmount(value){
  amount.value=value;
  amount.dispatchEvent(new Event('input',{bubbles:true}));
}

function showPlan(){
  get('budget-summary').textContent=plan?plan.budget+' → '+plan.target+' SOL':'Guthaben, Einsatz und Ziel';
  clear.hidden=!plan;
  const gain=plan?BigInt(toUnits(plan.target,9))-BigInt(toUnits(plan.budget,9)):0n;
  get('budget-gain').textContent=plan?'Differenz zum Ziel: '+formatSOL(gain)+' SOL':'';
}

if(plan){
  balance.value=plan.balance;
  budget.value=plan.budget;
  target.value=plan.target;
  if(sell.value.trim()===solMint) setAmount(plan.budget);
}
showPlan();

form.addEventListener('submit',event=>{
  event.preventDefault();
  try {
    const next=makeBudget(balance.value,budget.value,target.value);
    localStorage.setItem(budgetKey,JSON.stringify(next));
    plan=next;
    showPlan();
    if(sell.value.trim()===solMint) setAmount(plan.budget);
    status.textContent=sell.value.trim()===solMint
      ?'Plan gespeichert. Einsatz ins Swap-Formular übernommen.'
      :'Plan gespeichert. Der Einsatz gilt für Swaps mit SOL als Verkaufstoken.';
  } catch(error){
    status.textContent=error instanceof DOMException?'Der Plan konnte auf diesem Gerät nicht gespeichert werden.':error.message;
  }
});

clear.addEventListener('click',()=>{
  try {
    localStorage.removeItem(budgetKey);
    if(sell.value.trim()===solMint&&amount.value===plan?.budget) setAmount('');
    plan=null;
    form.reset();
    showPlan();
    status.textContent='Handelsplan entfernt.';
  } catch {
    status.textContent='Der Plan konnte auf diesem Gerät nicht entfernt werden.';
  }
});

let lastMint=sell.value.trim();
function syncSellMint(){
  const mint=sell.value.trim();
  if(mint===lastMint) return;
  lastMint=mint;
  if(plan) setAmount(mint===solMint?plan.budget:'');
}
get('trade-form').addEventListener('input',syncSellMint);
for(const id of ['preset','reverse']){
  get(id).addEventListener('click',()=>queueMicrotask(syncSellMint));
}
