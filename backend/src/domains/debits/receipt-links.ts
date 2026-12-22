export class ReceiptLinks {
  private links: { cell: string; url: string }[] = [];

  get count() { return this.links.length; }

  add(cell: string, url?: string | null): boolean {
    if (!url) return false;
    this.links.push({ cell, url });
    return true;
  }

  xml() {
    if (!this.count) return '';
    const refs = this.links.map(({ cell }, i) =>
      `<hyperlink ref="${cell}" r:id="rId${i + 1}"/>`);
    return `<hyperlinks>${refs.join('')}</hyperlinks>`;
  }

  relationships() {
    const targets = this.links.map(({ url }, i) => {
      const target = url.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
      return `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${target}" TargetMode="External"/>`;
    });
    return `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${targets.join('')}</Relationships>`;
  }
}
