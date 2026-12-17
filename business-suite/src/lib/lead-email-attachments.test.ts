import { describe, expect, it, vi, afterEach } from "vitest";
import { leadEmailAttachments, savedEmailAttachments } from "./lead-email-attachments";
import { buildRawEmail, loadEmailAttachments } from "./gmail.server";

afterEach(() => vi.unstubAllGlobals());

describe("Funding proposal attachment", () => {
  it('accepts stored pictures and documents and rejects unsafe metadata', () => {
    const files = [{filename:'photo.png',path:'user/template/photo.png',contentType:'image/png',size:100}];
    expect(savedEmailAttachments(files)).toEqual(files);
    expect(() => savedEmailAttachments([{...files[0],filename:'bad\r\nheader'}])).toThrow();
    expect(() => savedEmailAttachments([{...files[0],size:11*1024*1024}])).toThrow();
  });
  it("attaches the uploaded PDF only to Funding email 1", () => {
    expect(leadEmailAttachments("1ca8686e-462f-405e-a464-3115470db6fa").map(f => f.filename)).toEqual(["Serving_Foxes_-_Funding_Options_Proposal.pdf"]);
    expect(leadEmailAttachments("e2a2304c-a22c-40f9-8cd8-6313aae3bb00")).toEqual([]);
    expect(leadEmailAttachments(null)).toEqual([]);
  });
  it("loads PDF bytes and includes them as a MIME attachment without changing the message", async () => {
    const bytes = new TextEncoder().encode("%PDF-1.7\nexample");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(bytes, { headers: { "Content-Type": "application/pdf" } })));
    const attachments = await loadEmailAttachments([{ filename: "proposal.pdf", contentType: "application/pdf", size: bytes.length, url: "/proposal.pdf" }]);
    const raw = buildRawEmail({ to: "test@example.com", fromEmail: "funding@example.com", fromName: "Serving Foxes", subject: "Funding £10,000", body: "Original message", attachments });
    const mime = atob(raw.replace(/-/g, "+").replace(/_/g, "/"));
    expect(mime).toContain('Content-Disposition: attachment; filename="proposal.pdf"');
    expect(mime).toContain(btoa("%PDF-1.7\nexample"));
    expect(mime).toContain(btoa("Original message"));
  });
  it("fails closed when the PDF cannot be retrieved", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("missing", { status: 404 })));
    await expect(loadEmailAttachments(leadEmailAttachments("1ca8686e-462f-405e-a464-3115470db6fa"))).rejects.toThrow("Email not sent");
  });
});