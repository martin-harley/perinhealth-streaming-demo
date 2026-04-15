import { Injectable } from '@nestjs/common';
import { IDynamoDBService } from '../dynamodb/interfaces/dynamodb.interface';

/**
 * In-memory stub for IDynamoDBService.
 *
 * Design: all tables are stored in a Map<tableName, Map<compositeKey, item>>.
 * The composite key is the JSON-serialised value of the DynamoDB key fields
 * (accountId + meetingId for CallHistory), so put/get/update/delete are all O(1).
 *
 * Query semantics: the stub parses the key condition expression to extract
 * field names and their matching values, then filters the in-memory table
 * using exact equality — the same contract the real DynamoDB enforces.
 */
@Injectable()
export class DynamoDBStubService implements IDynamoDBService {
  private readonly store = new Map<string, Map<string, any>>();

  private table(tableName: string): Map<string, any> {
    if (!this.store.has(tableName)) {
      this.store.set(tableName, new Map());
    }
    return this.store.get(tableName)!;
  }

  private itemKey(key: Record<string, unknown>): string {
    // Stable key: sort fields so {accountId, meetingId} === {meetingId, accountId}
    const sorted = Object.keys(key)
      .sort()
      .reduce<Record<string, unknown>>((acc, k) => { acc[k] = key[k]; return acc; }, {});
    return JSON.stringify(sorted);
  }

  /**
   * Parses a DynamoDB key condition expression into a field→value map.
   * Handles: "accountId = :aId AND meetingId = :mId" and "recipientId = :rId"
   */
  private parseCondition(
    expression: string,
    attributeValues: Record<string, unknown>,
  ): Record<string, unknown> {
    const conditions: Record<string, unknown> = {};
    const parts = expression.split(/\s+AND\s+/i);
    for (const part of parts) {
      const match = part.trim().match(/^([\w#]+)\s*=\s*(:[\w]+)$/);
      if (match) {
        const field = match[1].replace(/^#/, '');
        conditions[field] = attributeValues[match[2]];
      }
    }
    return conditions;
  }

  async putItem(tableName: string, item: any): Promise<void> {
    this.table(tableName).set(this.itemKey(item), { ...item });
  }

  async getItem(tableName: string, key: any): Promise<any> {
    return this.table(tableName).get(this.itemKey(key)) ?? null;
  }

  async updateItem(
    tableName: string,
    key: any,
    updateExpression: string,
    expressionAttributeValues: any,
    expressionAttributeNames?: any,
  ): Promise<Record<string, unknown> | void> {
    const table = this.table(tableName);

    // Find item by exact key field match
    let existingKey: string | null = null;
    let existing: any = null;
    for (const [k, item] of table.entries()) {
      if (Object.entries(key).every(([f, v]) => item[f] === v)) {
        existingKey = k;
        existing = item;
        break;
      }
    }
    if (!existing || !existingKey) return undefined;

    const updated = { ...existing };
    const setMatch = updateExpression.match(/SET\s+(.+)/i);
    if (setMatch) {
      const pairs = setMatch[1].split(',').map((s) => s.trim());
      for (const pair of pairs) {
        const eqIdx = pair.indexOf('=');
        if (eqIdx === -1) continue;
        const namePart = pair.slice(0, eqIdx).trim();
        const valuePart = pair.slice(eqIdx + 1).trim();
        if (!(valuePart in expressionAttributeValues)) continue;
        const resolvedName =
          expressionAttributeNames?.[namePart] ?? namePart.replace(/^#/, '');
        updated[resolvedName] = expressionAttributeValues[valuePart];
      }
    }
    table.set(existingKey, updated);
    return updated;
  }

  async deleteItem(tableName: string, key: any): Promise<void> {
    // Find and delete by key field match (not serialised pk, which may differ)
    const table = this.table(tableName);
    for (const [k, item] of table.entries()) {
      if (Object.entries(key).every(([f, v]) => item[f] === v)) {
        table.delete(k);
        return;
      }
    }
  }

  async query(
    tableName: string,
    keyConditionExpression: string,
    expressionAttributeValues: any,
  ): Promise<any[]> {
    const conditions = this.parseCondition(keyConditionExpression, expressionAttributeValues);
    return Array.from(this.table(tableName).values()).filter((item) =>
      Object.entries(conditions).every(([field, value]) => item[field] === value),
    );
  }

  async queryWithFilter(
    tableName: string,
    keyConditionExpression: string,
    expressionAttributeValues: Record<string, unknown>,
    options?: {
      indexName?: string;
      filterExpression?: string;
      expressionAttributeNames?: Record<string, string>;
    },
  ): Promise<any[]> {
    const base = await this.query(tableName, keyConditionExpression, expressionAttributeValues);
    if (!options?.filterExpression) return base;

    // Parse filter expression: supports "fieldName = :placeholder" and "#alias = :placeholder"
    const filterMatch = options.filterExpression.trim().match(/^([\w#]+)\s*=\s*(:[\w]+)$/);
    if (!filterMatch) return base;

    const rawName = filterMatch[1];
    const placeholder = filterMatch[2];
    const fieldName =
      options.expressionAttributeNames?.[rawName] ?? rawName.replace(/^#/, '');
    const filterValue = expressionAttributeValues[placeholder];

    return base.filter((item) => item[fieldName] === filterValue);
  }

  async queryPaginated(
    tableName: string,
    keyConditionExpression: string,
    expressionAttributeValues: Record<string, unknown>,
    options?: {
      limit?: number;
      scanIndexForward?: boolean;
      exclusiveStartKey?: Record<string, unknown> | null;
    },
  ): Promise<{ items: any[]; lastEvaluatedKey: Record<string, unknown> | null }> {
    const items = await this.query(tableName, keyConditionExpression, expressionAttributeValues);
    const limited = options?.limit ? items.slice(0, options.limit) : items;
    return { items: limited, lastEvaluatedKey: null };
  }

  async scan(tableName: string): Promise<any[]> {
    return Array.from(this.table(tableName).values());
  }
}
