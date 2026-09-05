// Public metadata only: questions and review notes stay in server-only modules.
export const testRoomBanks = [
 {id:'studio',prefix:'A',title:'Studio originals',subtitle:'Eight authored practice stations',description:'Fictional scenarios for rehearsal.'},
];
export const testRoomBank = id => testRoomBanks.find(bank=>bank.id===id);
export const bankStationIds = bankId => {const bank=testRoomBank(bankId);return bank?Array.from({length:8},(_,i)=>bank.prefix+String(i+1).padStart(2,'0')):[];};
export const bankForStation = id => testRoomBanks.find(bank=>bankStationIds(bank.id).includes(id));
export const isTestRoomStation = id => !!bankForStation(id);
