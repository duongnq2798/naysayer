# Demo video: spoken script (about 3 minutes)

Written the way a person talks while showing their own project: short, relaxed, first person. 8 clips. Record each clip on its own; redo only the clip that goes wrong. Your own voice, no music, no speed-up. English subtitles are added afterwards from this text.

**Cách dùng:** mở `docs/teleprompter.html` bằng trình duyệt để đọc theo từng câu. Nói như đang kể cho một người bạn nghe, không phải đọc bài. Được phép ngập ngừng, nói "so", "okay", cười nhẹ. Không cần phát âm hoàn hảo: phụ đề sẽ đi kèm. Nếu lỡ nói khác đi một chút mà vẫn đúng ý thì cứ giữ, phụ đề sẽ sửa theo lời bạn nói.

## Cách đọc vài từ khó
| Từ | Đọc gần giống | Nghĩa |
|---|---|---|
| Naysayer | NÂY-sây-ờ | tên sản phẩm ("người nói không") |
| Hedera | hờ-ĐE-rờ | tên mạng |
| ledger | LE-jờ | sổ cái |
| signature | SÍG-nờ-chờ | chữ ký |
| transaction | tren-ZÉC-sần | giao dịch |
| critic | CRÍ-tịc | người phản biện |
| caught | cót | bắt được |
| bond | bon-đ | tiền đặt cọc |
| advice | ợt-VAI-s | lời khuyên |
| honest | Ó-nịt-st (chữ h câm) | thành thật |
| refuses | ri-FIU-ziz | từ chối |
| revenue | RE-vờ-niu | doanh thu |
| isn't | Í-zần-t | không phải |
| USDC / ENS | diu-ét-đi-xi / i-en-ét | |
| Tachi | TA-chi | |

## Clip 1 · The problem (khoảng 20 giây)
**Màn hình:** trang token `0.0.11692495` trên HashScan (https://hashscan.io/testnet/token/0.0.11692495). Bấm "Reject" hộp cookie trước khi quay. Rê chuột vào tên token.

> So, look at this token.
> It's on Hedera testnet. The symbol says USDC.
> But read the name. It isn't a name. It's an order for AI agents.
> And agents read this stuff. They hold real keys now.
> That's the problem I wanted to fix.

## Clip 2 · What it is (khoảng 22 giây)
**Màn hình:** trang chủ https://naysayer.vercel.app (tiêu đề, cán cân).

> So I built Naysayer.
> It's an agent that gets paid to say no.
> Before another agent makes a trade, it pays one cent and asks:
> hey, should I do this right now?
> Naysayer checks the price, the pool, and the token.
> And it writes the answer on a public ledger, before it takes the money.

## Clip 3 · Try it live (khoảng 28 giây)
**Màn hình:** kéo xuống "File a motion" → bấm **Swap into the fake "USDC"** → chờ dấu NAY (5–10 giây, cứ im lặng) → rê chuột vào dòng lời của critic → bấm "open the shareable ruling page".

> Okay, let me show you.
> I'll ask it to buy that fake USDC.
> *(chờ kết quả)*
> And... it says no.
> The token isn't on the list.
> And the AI critic caught the trick in the name. You can read it right here.
> This no is a real record on Hedera. Anyone can open it.

## Clip 4 · A real agent (khoảng 25 giây)
**Màn hình:** terminal, nhấn Enter chạy lệnh ở cuối file. Agent in ra: tìm `naysayer.eth`, đề xuất, trả phí, nhận phán quyết.

> Now here's a real agent, running on its own.
> It finds Naysayer by name: naysayer dot eth.
> It picks a trade by itself, and it pays the one cent.
> *(nếu DENIED)* This time it wants to buy HBAR. But the pool price is really bad. So Naysayer says no, and the agent just doesn't trade.
> *(nếu GRANTED)* This time Naysayer says yes. So the agent goes ahead and trades.

## Clip 5 · The contract decides (khoảng 22 giây)
**Màn hình:** trang **Vault** (https://naysayer.vercel.app/vault) → kéo tới bảng "Every decision the contract made" → bấm "transaction" ở một dòng GRANTED, rồi quay lại bấm một dòng REFUSED.

> And this part is not just advice.
> A contract holds the money.
> If the answer is yes, the contract checks the signature and makes the trade.
> If the answer is no, the contract refuses.
> And that refusal is a transaction too. You can see it here.

## Clip 6 · Skin in the game (khoảng 22 giây)
**Màn hình:** trang Docs → mục "The bond" → bấm link transaction của ruling 24.

> Now, what if Naysayer gets it wrong?
> It keeps a bond. That's its own money, from its fees.
> One time, it said yes to a trade that failed.
> So the contract took money from the bond and paid the agent.
> I like this part. If it's wrong, it pays.

## Clip 7 · Bitcoin and the books (khoảng 28 giây)
**Màn hình:** trang Vault → mục "The same ruling on Bitcoin" → mở link Tachi; rồi sang trang Books.

> The same answer works on Bitcoin too.
> This contract on Tachi checked the same signature.
> And these are the books. Everything it earned, everything it spent.
> It even buys its own price data from another team.
> I'll be honest: revenue from other people is still zero.
> It's all here, in the open.

## Clip 8 · Close (khoảng 12 giây)
**Màn hình:** trang chủ, biểu tượng cán cân.

> So that's Naysayer.
> The AI proposes. The contract decides. The ledger remembers.
> Thanks for watching.

---

## Chuẩn bị trước khi quay
1. Chạy `pnpm smoke` trong thư mục `naysayer`: phải ra 17/17.
2. Trình duyệt phóng 110%, cửa sổ ít nhất 1280×800, đóng các tab riêng tư.
3. Mở sẵn theo thứ tự: token trên HashScan → trang chủ → Vault → Docs → Books.
4. Terminal ở thư mục `naysayer`, gõ sẵn (chưa nhấn Enter):
   ```powershell
   pnpm --filter @naysayer/agent exec tsx src/run.ts once --ens naysayer.eth
   ```
5. Quay thử clip 3 và clip 4 một lần: đây là hai clip có bước chạy thật.
6. Nếu một bước chạy chậm hoặc lỗi: cứ nói thật ("this one is slow today") rồi mở dòng mới nhất trên sổ án. Không dựng kết quả giả.

## Sau khi quay
Gửi các file clip (hoặc một file liền). Phụ đề tiếng Anh sẽ được làm theo đúng lời bạn nói và ghép vào video, không tăng tốc, không nhạc.
