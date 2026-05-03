const MAX_len = 5;

export function generateRandomId() {
    let ans = "";
    const subset = "1234567890qwertyuiopasdfghjklzxcvbnm";
    for (let i = 0; i < MAX_len; i++) {
        ans += subset[Math.floor(Math.random() * subset.length)];
    }
    return ans;
}
