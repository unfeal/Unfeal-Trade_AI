import {writeFile} from 'node:fs/promises';
import {Keypair} from '@solana/web3.js';

const destination=process.argv[2];
if (!destination) throw Error('Gib einen privaten lokalen Zielpfad außerhalb des App-Ordners an.');
const wallet=Keypair.generate();
await writeFile(destination,JSON.stringify([...wallet.secretKey]),{flag:'wx',mode:0o600,flush:true});
console.log('Öffentliche Bot-Wallet:',wallet.publicKey.toBase58());
