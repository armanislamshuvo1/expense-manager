import { describe, it, expect, vi, afterEach } from 'vitest';
import mongoose from 'mongoose';
import ExcelJS from 'exceljs';
import User from '../models/User.js';
import Account from '../models/Account.js';
import Category from '../models/Category.js';
import Transaction from '../models/Transaction.js';
import { exportData, commitImportData } from '../controllers/syncExportImportController.js';
import { parseXLSXBuffer, convertRowsToPayload } from '../services/exportImportService.js';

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

describe('Import/Export TRANSFER toAccountId validation & round-trip', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('includes Destination Account in XLSX export and round-trips TRANSFER transactions', async () => {
    const userId = '507f1f77bcf86cd799439011';
    const srcAccId = '507f1f77bcf86cd799439021';
    const dstAccId = '507f1f77bcf86cd799439022';

    vi.spyOn(User, 'findById').mockReturnValue({
      select: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue({ _id: userId, baseCurrency: 'MYR' })
    });
    vi.spyOn(Account, 'find').mockReturnValue({
      lean: vi.fn().mockResolvedValue([
        { _id: srcAccId, name: 'Maybank', type: 'BANK', balance: 1000, currency: 'MYR' },
        { _id: dstAccId, name: 'Wise USD', type: 'SAVINGS', balance: 200, currency: 'USD' }
      ])
    });
    vi.spyOn(Category, 'find').mockReturnValue({
      lean: vi.fn().mockResolvedValue([])
    });
    vi.spyOn(Transaction, 'find').mockReturnValue({
      sort: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue([
        {
          _id: '507f1f77bcf86cd799439031',
          accountId: srcAccId,
          toAccountId: dstAccId,
          type: 'TRANSFER',
          amount: 500,
          currency: 'MYR',
          date: new Date('2026-12-01T00:00:00Z'),
          description: 'Fund Wise'
        }
      ])
    });

    const req = { user: { id: userId }, query: { format: 'xlsx' } };
    const res = createMockRes();
    const next = vi.fn();

    await exportData(req, res, next);
    expect(next).not.toHaveBeenCalled();

    const buffer = res.getChunksBuffer();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const txSheet = workbook.getWorksheet('Transactions');
    const headers = txSheet.getRow(1).values;
    expect(headers).toContain('Destination Account');

    const payload = await parseXLSXBuffer(buffer);
    expect(payload.transactions).toHaveLength(1);
    expect(payload.transactions[0].type).toBe('TRANSFER');
    expect(payload.transactions[0].toAccountRef).toBeTruthy();
    expect(payload.transactions[0].toAccountRef).not.toBe(payload.transactions[0].accountRef);
  });

  it('commits TRANSFER without resolvable toAccountRef as EXPENSE without Mongoose validation error', async () => {
    const userId = '507f1f77bcf86cd799439011';
    const acc1Id = new mongoose.Types.ObjectId('507f1f77bcf86cd799439021');
    const acc2Id = new mongoose.Types.ObjectId('507f1f77bcf86cd799439022');
    const cat1Id = new mongoose.Types.ObjectId('507f1f77bcf86cd799439041');

    vi.spyOn(mongoose, 'startSession').mockRejectedValue(new Error('No replica set'));

    vi.spyOn(Account, 'find').mockImplementation(() => {
      const accounts = [
        { _id: acc1Id, name: 'Main Account', type: 'SAVINGS', balance: 1000, currency: 'MYR', save: vi.fn().mockResolvedValue(true) },
        { _id: acc2Id, name: 'Savings', type: 'SAVINGS', balance: 500, currency: 'MYR', save: vi.fn().mockResolvedValue(true) }
      ];
      return {
        session: vi.fn().mockResolvedValue(accounts)
      };
    });

    vi.spyOn(Category, 'find').mockReturnValue({
      session: vi.fn().mockResolvedValue([
        { _id: cat1Id, name: 'General', type: 'EXPENSE' }
      ])
    });

    vi.spyOn(Transaction, 'find').mockReturnValue({
      select: vi.fn().mockReturnThis(),
      lean: vi.fn().mockReturnThis(),
      session: vi.fn().mockResolvedValue([])
    });

    let insertedDocs = [];
    vi.spyOn(Transaction, 'insertMany').mockImplementation(async (docs) => {
      for (const doc of docs) {
        const validationErr = new Transaction(doc).validateSync();
        if (validationErr) throw validationErr;
      }
      insertedDocs = docs;
      return docs;
    });

    vi.spyOn(Transaction, 'aggregate').mockReturnValue({
      session: vi.fn().mockResolvedValue([])
    });
    vi.spyOn(Account, 'bulkWrite').mockResolvedValue({});

    const req = {
      user: { id: userId },
      body: {
        strategy: 'MERGE',
        payload: {
          accounts: [
            { oldId: 'acc_1', name: 'Main Account', type: 'SAVINGS', balance: 0, currency: 'MYR' },
            { oldId: 'acc_2', name: 'Savings', type: 'SAVINGS', balance: 0, currency: 'MYR' }
          ],
          categories: [
            { oldId: 'cat_1', name: 'General', type: 'EXPENSE' }
          ],
          transactions: [
            {
              clientTxId: 'tx_missing_to',
              accountRef: 'acc_1',
              toAccountRef: null,
              categoryRef: 'cat_1',
              type: 'TRANSFER',
              amount: 100,
              currency: 'MYR',
              date: '2026-12-01T00:00:00Z',
              description: 'Transfer without destination'
            },
            {
              clientTxId: 'tx_valid_transfer',
              accountRef: 'acc_1',
              toAccountRef: 'acc_2',
              categoryRef: null,
              type: 'TRANSFER',
              amount: 200,
              currency: 'MYR',
              date: '2026-12-02T00:00:00Z',
              description: 'Valid transfer'
            }
          ]
        }
      }
    };

    const res = createMockRes();
    const next = vi.fn();

    await commitImportData(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.getStatusCode()).toBe(200);
    expect(insertedDocs).toHaveLength(2);

    expect(insertedDocs[0].type).toBe('EXPENSE');
    expect(insertedDocs[0].toAccountId).toBeUndefined();
    expect(insertedDocs[0].categoryId).toEqual(cat1Id);

    expect(insertedDocs[1].type).toBe('TRANSFER');
    expect(insertedDocs[1].toAccountId).toEqual(acc2Id);
    expect(insertedDocs[1].categoryId).toBeUndefined();
  });

  it('does not misclassify Transaction/Contra types as TRANSFER in convertRowsToPayload', () => {
    const payload = convertRowsToPayload([
      ['Date', 'Type', 'Amount', 'Account', 'Category'],
      ['2026-12-01', 'Transaction', '50', 'Cash', 'Food']
    ]);
    expect(payload.transactions).toHaveLength(1);
    expect(payload.transactions[0].type).toBe('EXPENSE');
  });
});
