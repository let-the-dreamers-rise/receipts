/** the message a caller signs to link a Telegram channel; the keeper checks the same text */
export const linkMessage = (chat: string, caller: string) => `Receipts: post my calls to Telegram ${chat}\nCaller: ${caller.toLowerCase()}`;
