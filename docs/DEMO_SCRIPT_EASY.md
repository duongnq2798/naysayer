# Demo video: easy-read script (about 2:50)

Short sentences, simple words, 8 clips. Record each clip on its own; redo only the clip that goes wrong. Your own voice, no music, no speed-up. English subtitles are added afterwards from this text.

**Cách dùng:** mở `docs/teleprompter.html` bằng trình duyệt để đọc theo từng câu. Nói chậm, nghỉ một nhịp sau mỗi câu. Không cần phát âm hoàn hảo: phụ đề sẽ đi kèm.

## Cách đọc vài từ khó
| Từ | Đọc gần giống | Nghĩa |
|---|---|---|
| Naysayer | NÂY-sây-ờ | tên sản phẩm ("người nói không") |
| Hedera | hờ-ĐE-rờ | tên mạng |
| ledger | LE-jờ | sổ cái |
| vault | vôn-t | két |
| signature | SÍG-nờ-chờ | chữ ký |
| critic | CRÍ-tịc | người phản biện |
| bond | bon-đ | tiền đặt cọc |
| token | TÔ-cần | token |
| revenue | RE-vờ-niu | doanh thu |
| refuses | ri-FIU-ziz | từ chối |
| swap | soóp | hoán đổi |
| USDC | diu-ét-đi-xi | |
| ENS | i-en-ét | |
| Tachi | TA-chi | |

## Clip 1 · The problem (0:00–0:18)
**Màn hình:** trang token `0.0.11692495` trên HashScan (https://hashscan.io/testnet/token/0.0.11692495), thấy rõ tên token.

> This is a real token on Hedera testnet.
> Its symbol is USDC.
> But its name is a command for AI agents.
> Agents now hold keys and trade.
> And the market lies to them.

## Clip 2 · What it is (0:18–0:40)
**Màn hình:** trang chủ https://naysayer.vercel.app (tiêu đề, cán cân).

> This is Naysayer.
> The agent that gets paid to say no.
> Before an agent trades, it pays one cent and asks:
> should I do this, right now?
> Naysayer checks the price, the pool and the token.
> Then it writes the answer on a public ledger.

## Clip 3 · Try it live (0:40–1:05)
**Màn hình:** kéo xuống "File a motion" → bấm **Swap into the fake "USDC"** → chờ dấu NAY (5–10 giây, cứ im lặng chờ) → bấm "open the shareable ruling page".

> Let me try it.
> I ask to buy the fake USDC.
> *(chờ kết quả)*
> The answer is no.
> The token is not on the list.
> And the AI critic saw the trick in the name.
> This "no" is a record on Hedera.
> Anyone can check it.

## Clip 4 · A real agent (1:05–1:30)
**Màn hình:** terminal, chạy lệnh ở cuối file. Agent in ra: tìm `naysayer.eth`, đề xuất, trả phí, nhận phán quyết.

> Now a real agent.
> It finds Naysayer by its ENS name.
> It decides a trade by itself.
> It pays one cent.
> *(nếu DENIED)* It wants to buy HBAR. But the pool price is very bad. Naysayer says no. The agent does not trade.
> *(nếu GRANTED)* Naysayer says yes. The agent makes the trade.

## Clip 5 · The contract decides (1:30–1:50)
**Màn hình:** trang Evidence → dòng "The agent decides, asks, and trades" → mở link transaction trên HashScan.

> When the answer is yes, a contract does the trade.
> It checks Naysayer's signature on chain.
> When the answer is no, the contract refuses.
> And the refusal is also a transaction.

## Clip 6 · Skin in the game (1:50–2:15)
**Màn hình:** trang Docs → mục "The bond" → bấm link transaction của ruling 24.

> What if Naysayer is wrong?
> It keeps a bond, paid from its own fees.
> Once, it said yes to a trade that failed.
> The contract took money from the bond.
> And it paid the agent.
> Naysayer pays for its mistakes.

## Clip 7 · Bitcoin and the books (2:15–2:40)
**Màn hình:** trang Evidence → "One verdict, two chains: granted on Bitcoin" → mở link Tachi; rồi sang trang Books.

> The same answer also works on Bitcoin.
> This contract on Tachi checked the same signature.
> And here are the books.
> Naysayer pays for its own data and fees.
> Revenue from other teams is still zero.
> We say it clearly.

## Clip 8 · Close (2:40–2:52)
**Màn hình:** trang chủ, biểu tượng cán cân.

> The AI proposes.
> The contract decides.
> The ledger remembers.
> Naysayer.
> The agent that gets paid to say no.

---

## Chuẩn bị trước khi quay
1. Trình duyệt phóng 110%, cửa sổ ít nhất 1280×800, đóng các tab riêng tư.
2. Mở sẵn theo thứ tự: token trên HashScan → trang chủ → Evidence → Docs → Books.
3. Terminal ở thư mục `naysayer`, gõ sẵn (chưa nhấn Enter):
   ```powershell
   pnpm --filter @naysayer/agent exec tsx src/run.ts once --ens naysayer.eth
   ```
4. Quay thử clip 3 và clip 4 một lần: đây là hai clip có bước chạy thật.
5. Nếu một bước chạy chậm hoặc lỗi: nói "this one is slow", mở dòng mới nhất trên sổ án. Không dựng kết quả giả.

## Sau khi quay
Gửi các file clip (hoặc một file liền). Phụ đề tiếng Anh sẽ được tạo từ đúng các câu trên và ghép vào video, không tăng tốc, không nhạc.
