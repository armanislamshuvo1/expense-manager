import { describe, it, expect, vi, afterEach } from 'vitest';
import ExcelJS from 'exceljs';
import User from '../models/User.js';
import Account from '../models/Account.js';
import Category from '../models/Category.js';
import Transaction from '../models/Transaction.js';
import { exportData } from '../controllers/syncExportImportController.js';
import { stripEmojis } from '../services/exportImportService.js';
import { segmentTextByFont, FONT_NAMES } from '../utils/pdfUnicodeHelper.js';

function createMockRes() {
  const headers = {};
  let body = null;
  let statusCode = 200;
  const chunks = [];

  const res = {
    status(code) {
      statusCode = code;
      return res;
    },
    setHeader(name, value) {
      headers[name.toLowerCase()] = value;
    },
    send(data) {
      body = data;
      return res;
    },
    json(data) {
      body = data;
      return res;
    },
    write(chunk) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      return true;
    },
    end(chunk) {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      return res;
    },
    on() {
      return res;
    },
    once() {
      return res;
    },
    emit() {
      return true;
    },
    getStatusCode: () => statusCode,
    getHeaders: () => headers,
    getBody: () => body,
    getChunksBuffer: () => Buffer.concat(chunks)
  };
  return res;
}

const SAMPLE_DATA = {
  userId: '507f1f77bcf86cd799439011',
  user: {
    _id: '507f1f77bcf86cd799439011',
    baseCurrency: 'BDT',
    preferredCurrencies: ['BDT', 'USD'],
    settings: {}
  },
  accounts: [
    { _id: 'acc_1', name: '💵 নগদ ওয়ালেট', type: 'CASH', balance: 5000, currency: 'BDT' },
    { _id: 'acc_2', name: '🏦 Bank Café', type: 'BANK', balance: 12000, currency: 'USD' }
  ],
  categories: [
    { _id: 'cat_bn', name: '🍛 খাবার', emoji: '🍛', color: '#10B981', type: 'EXPENSE' },
    { _id: 'cat_ar', name: 'طعام عربي', emoji: '🍽️', color: '#F59E0B', type: 'EXPENSE' },
    { _id: 'cat_hi', name: 'भोजन', emoji: '🥘', color: '#EF4444', type: 'EXPENSE' },
    { _id: 'cat_cjk', name: '餐饮美食', emoji: '🍜', color: '#6366F1', type: 'EXPENSE' },
    { _id: 'cat_ru', name: 'Продукты', emoji: '🛒', color: '#EC4899', type: 'EXPENSE' }
  ],
  transactions: [
    {
      _id: 'tx_1',
      clientTxId: 'c1',
      accountId: 'acc_1',
      categoryId: 'cat_bn',
      type: 'EXPENSE',
      amount: 250,
      currency: 'BDT',
      convertedAmount: 250,
      date: new Date('2026-12-10T10:00:00Z'),
      description: '🍔 দুপুরের খাবার র\u200D্যাব (Lunch) ৳250',
      note: 'বাংলা নোট'
    },
    {
      _id: 'tx_2',
      clientTxId: 'c2',
      accountId: 'acc_2',
      categoryId: 'cat_ar',
      type: 'EXPENSE',
      amount: 45,
      currency: 'SAR',
      convertedAmount: 45,
      date: new Date('2026-12-09T10:00:00Z'),
      description: 'غداء مع أصدقاء Café naïve',
      note: 'ملاحظة عربية'
    },
    {
      _id: 'tx_3',
      clientTxId: 'c3',
      accountId: 'acc_1',
      categoryId: 'cat_hi',
      type: 'EXPENSE',
      amount: 300,
      currency: 'INR',
      convertedAmount: 300,
      date: new Date('2026-12-08T10:00:00Z'),
      description: 'दोपहर का खाना क\u200Dष ₹300',
      note: 'हिन्दी नोट'
    },
    {
      _id: 'tx_4',
      clientTxId: 'c4',
      accountId: 'acc_2',
      categoryId: 'cat_cjk',
      type: 'EXPENSE',
      amount: 120,
      currency: 'CNY',
      convertedAmount: 120,
      date: new Date('2026-12-07T10:00:00Z'),
      description: '北京烤鸭 繁體中文 日本語 한국어',
      note: 'Family 👨‍👩‍👧 dinner'
    },
    {
      _id: 'tx_5',
      clientTxId: 'c5',
      accountId: 'acc_2',
      categoryId: 'cat_ru',
      type: 'EXPENSE',
      amount: 500,
      currency: 'RUB',
      convertedAmount: 500,
      date: new Date('2026-12-06T10:00:00Z'),
      description: 'Привет мир — résumé €500',
      note: 'Кириллица'
    }
  ]
};

function mockMongooseQueries() {
  vi.spyOn(User, 'findById').mockResolvedValue(SAMPLE_DATA.user);
  vi.spyOn(Account, 'find').mockReturnValue({ lean: async () => SAMPLE_DATA.accounts });
  vi.spyOn(Category, 'find').mockReturnValue({ lean: async () => SAMPLE_DATA.categories });
  vi.spyOn(Transaction, 'find').mockReturnValue({
    sort: () => ({ lean: async () => SAMPLE_DATA.transactions })
  });
}

describe('Unicode & Multilingual Export Support', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('stripEmojis ZWJ handling', () => {
    it('preserves \\u200D (ZWJ) in non-emoji Indic and Arabic text', () => {
      const bengaliZwj = 'র\u200D্যাব খাবার';
      const devanagariZwj = 'क\u200Dष भोजन';
      const arabicZwj = 'ل\u200Dا طعام';

      expect(stripEmojis(bengaliZwj)).toBe('র\u200D্যাব খাবার');
      expect(stripEmojis(devanagariZwj)).toBe('क\u200Dष भोजन');
      expect(stripEmojis(arabicZwj)).toBe('ل\u200Dا طعام');
    });

    it('strips standalone emojis and emoji ZWJ sequences cleanly', () => {
      expect(stripEmojis('🍔 খাবার')).toBe('খাবার');
      expect(stripEmojis('👨‍👩‍👧 Family')).toBe('Family');
      expect(stripEmojis('🏃‍♂️ Morning Run')).toBe('Morning Run');
      expect(stripEmojis('👋🏽 Café')).toBe('Café');
    });
  });

  describe('segmentTextByFont mixed-script segmentation', () => {
    it('segments mixed Latin, Bengali, Arabic, Devanagari, CJK, and Korean runs', () => {
      const runs = segmentTextByFont('Food খাবার طعام भोजन 中文 한국어', false);
      const fonts = runs.map(r => r.font);
      expect(fonts).toContain(FONT_NAMES.LATIN);
      expect(fonts).toContain(FONT_NAMES.BENGALI);
      expect(fonts).toContain(FONT_NAMES.ARABIC);
      expect(fonts).toContain(FONT_NAMES.DEVANAGARI);
      expect(fonts).toContain(FONT_NAMES.CJK);
      expect(fonts).toContain(FONT_NAMES.KOREAN);
    });
  });

  describe('exportData controller across formats', () => {
    it('generates PDF with embedded Unicode TrueType fonts and no Helvetica', async () => {
      mockMongooseQueries();
      const req = { user: { id: SAMPLE_DATA.userId }, query: { format: 'pdf' } };
      const res = createMockRes();
      const next = vi.fn();

      await exportData(req, res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.getStatusCode()).toBe(200);
      expect(res.getHeaders()['content-type']).toBe('application/pdf');

      const pdfBuf = res.getBody();
      expect(Buffer.isBuffer(pdfBuf)).toBe(true);
      expect(pdfBuf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
      expect(res.getHeaders()['content-length']).toBe(pdfBuf.length);

      const pdfLatin1 = pdfBuf.toString('latin1');
      expect(pdfLatin1).toContain('/CIDFontType2');
      expect(pdfLatin1).toContain('/ToUnicode');
      expect(pdfLatin1).toContain('/FontDescriptor');
      expect(pdfLatin1).toContain('NotoSans');
      expect(pdfLatin1).not.toContain('Helvetica');
    });

    it('generates UTF-8 BOM CSV preserving Unicode scripts and ZWJ ligatures', async () => {
      mockMongooseQueries();
      const req = { user: { id: SAMPLE_DATA.userId }, query: { format: 'csv' } };
      const res = createMockRes();
      const next = vi.fn();

      await exportData(req, res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.getStatusCode()).toBe(200);
      expect(res.getHeaders()['content-type']).toBe('text/csv; charset=utf-8');

      const csv = res.getBody();
      expect(csv.startsWith('\uFEFF')).toBe(true);
      expect(csv).toContain('দুপুরের খাবার র\u200D্যাব (Lunch) ৳250');
      expect(csv).toContain('غداء مع أصدقاء Café naïve');
      expect(csv).toContain('दोपहर का खाना क\u200Dष ₹300');
      expect(csv).toContain('北京烤鸭 繁體中文 日本語 한국어');
      expect(csv).toContain('Привет мир — résumé €500');
      expect(csv).not.toContain('🍔');
      expect(csv).not.toContain('👨‍👩‍👧');
    });

    it('generates XLSX preserving Unicode scripts and ZWJ ligatures', async () => {
      mockMongooseQueries();
      const req = { user: { id: SAMPLE_DATA.userId }, query: { format: 'xlsx' } };
      const res = createMockRes();
      const next = vi.fn();

      await exportData(req, res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.getHeaders()['content-type']).toBe(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );

      const xlsxBuf = res.getChunksBuffer();
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(xlsxBuf);

      const txSheet = workbook.getWorksheet('Transactions');
      expect(txSheet).toBeDefined();
      const headerRow = txSheet.getRow(1);
      let descColIdx = 8;
      headerRow.eachCell((cell, colNumber) => {
        if (cell.value === 'Description') descColIdx = colNumber;
      });
      const descriptions = [];
      txSheet.eachRow((row, rowNumber) => {
        if (rowNumber > 1) descriptions.push(row.getCell(descColIdx).value);
      });

      expect(descriptions).toContain('দুপুরের খাবার র\u200D্যাব (Lunch) ৳250');
      expect(descriptions).toContain('غداء مع أصدقاء Café naïve');
      expect(descriptions).toContain('दोपहर का खाना क\u200Dष ₹300');
      expect(descriptions).toContain('北京烤鸭 繁體中文 日本語 한국어');
      expect(descriptions).toContain('Привет мир — résumé €500');
    });

    it('generates JSON preserving all Unicode strings', async () => {
      mockMongooseQueries();
      const req = { user: { id: SAMPLE_DATA.userId }, query: { format: 'json' } };
      const res = createMockRes();
      const next = vi.fn();

      await exportData(req, res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.getStatusCode()).toBe(200);

      const parsed = JSON.parse(res.getBody());
      expect(parsed.transactions[0].description).toBe('🍔 দুপুরের খাবার র\u200D্যাব (Lunch) ৳250');
      expect(parsed.transactions[1].description).toBe('غداء مع أصدقاء Café naïve');
      expect(parsed.transactions[3].description).toBe('北京烤鸭 繁體中文 日本語 한국어');
    });
  });
});
