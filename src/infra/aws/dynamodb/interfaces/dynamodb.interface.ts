export type DynamoItem = Record<string, unknown>;

export interface IDynamoDBService {
  getItem(tableName: string, key: DynamoItem): Promise<DynamoItem | null>;
  putItem(tableName: string, item: DynamoItem, options?: { conditionExpression?: string }): Promise<void>;
  updateItem(
    tableName: string,
    key: DynamoItem,
    updateExpression: string,
    expressionAttributeValues: DynamoItem,
    expressionAttributeNames?: Record<string, string>,
    options?: { returnValues?: 'ALL_NEW' | 'NONE' },
  ): Promise<DynamoItem | void>;
  deleteItem(tableName: string, key: DynamoItem): Promise<void>;
  query(
    tableName: string,
    keyConditionExpression: string,
    expressionAttributeValues: DynamoItem,
    indexName?: string,
  ): Promise<DynamoItem[]>;
  queryWithFilter(
    tableName: string,
    keyConditionExpression: string,
    expressionAttributeValues: DynamoItem,
    options?: {
      indexName?: string;
      filterExpression?: string;
      expressionAttributeNames?: Record<string, string>;
    },
  ): Promise<DynamoItem[]>;
  queryPaginated(
    tableName: string,
    keyConditionExpression: string,
    expressionAttributeValues: DynamoItem,
    options?: {
      limit?: number;
      scanIndexForward?: boolean;
      exclusiveStartKey?: DynamoItem | null;
      indexName?: string;
      filterExpression?: string;
      expressionAttributeNames?: Record<string, string>;
    },
  ): Promise<{ items: DynamoItem[]; lastEvaluatedKey: DynamoItem | null }>;
  scan(
    tableName: string,
    filterExpression?: string,
    expressionAttributeValues?: DynamoItem,
    expressionAttributeNames?: Record<string, string>,
  ): Promise<DynamoItem[]>;
}
