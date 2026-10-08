const ethers = require("ethers");
const key = "0xac0974bec39a17e36ba4a6b4d23ff9289c4820d8033d6f8e7d40f3444c248f2a";
console.log("key length:", key.length);
const w = new ethers.Wallet(key);
console.log("derived:", w.address);
console.log("expected:", "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266");