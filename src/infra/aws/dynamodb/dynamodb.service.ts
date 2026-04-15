import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DynamoDBClient,
  GetItemCommand,
  PutItemCommand,
  UpdateItemCommand,
  DeleteItemCommand,
  QueryCommand,
  ScanCommand,
  type DynamoDBClientConfig,
} from '@aws-sdk/client-dynamodb';
import { IDynamoDBService } from './interfaces/dynamodb.interface';
import { marshall, unmarshall } from '@aws-sdk/util-dynamodb';

/**
 * DynamoDB service implementation for AWS DynamoDB operations.
 */
@Injectable()
export class DynamoDBService implements IDynamoDBService {
  private readonly dynamoDBClient: DynamoDBClient;

  constructor(private readonly configService: ConfigService) {
    const awsConfig = this.configService.get<{
      region: string;
      credentials: { accessKeyId: string; secretAccessKey: string };
    }>('aws');
    if (!awsConfig) {
      throw new Error('AWS configuration is missing');
    }
    const config: DynamoDBClientConfig = {
      region: awsConfig.region,
      credentials: awsConfig.credentials,
    };
    this.dynamoDBClient = new DynamoDBClient(config);
  }

  async getItem(tableName: string, key: any): Promise<any> {
    const command = new GetItemCommand({
      TableName: tableName,
      Key: marshall(key, { removeUndefinedValues: true }),
    });
    const response = await this.dynamoDBClient.send(command);
    return response.Item ? unmarshall(response.Item) : null;
  }

  async putItem(
    tableName: string,
    item: any,
    options?: { conditionExpression?: string },
  ): Promise<void> {
    const command = new PutItemCommand({
      TableName: tableName,
      Item: marshall(item, { removeUndefinedValues: true }),
      ...(options?.conditionExpression && {
        ConditionExpression: options.conditionExpression,
      }),
    });
    await this.dynamoDBClient.send(command);
  }

  async updateItem(
    tableName: string,
    key: any,
    updateExpression: string,
    expressionAttributeValues: any,
    expressionAttributeNames?: any,
    options?: { returnValues?: 'ALL_NEW' | 'NONE' },
  ): Promise<Record<string, unknown> | void> {
    const command = new UpdateItemCommand({
      TableName: tableName,
      Key: marshall(key, { removeUndefinedValues: true }),
      UpdateExpression: updateExpression,
      ExpressionAttributeValues: marshall(expressionAttributeValues, {
        removeUndefinedValues: true,
      }),
      ExpressionAttributeNames: expressionAttributeNames,
      ReturnValues: options?.returnValues ?? 'NONE',
    });
    const response = await this.dynamoDBClient.send(command);
    if (options?.returnValues === 'ALL_NEW' && response.Attributes) {
      return unmarshall(response.Attributes) as Record<string, unknown>;
    }
  }

  async deleteItem(tableName: string, key: any): Promise<void> {
    const command = new DeleteItemCommand({
      TableName: tableName,
      Key: marshall(key, { removeUndefinedValues: true }),
    });
    await this.dynamoDBClient.send(command);
  }

  async query(
    tableName: string,
    keyConditionExpression: string,
    expressionAttributeValues: any,
    indexName?: string,
  ): Promise<any[]> {
    const command = new QueryCommand({
      TableName: tableName,
      KeyConditionExpression: keyConditionExpression,
      ExpressionAttributeValues: marshall(expressionAttributeValues, {
        removeUndefinedValues: true,
      }),
      IndexName: indexName,
    });
    const response = await this.dynamoDBClient.send(command);
    return response.Items ? response.Items.map((item) => unmarshall(item)) : [];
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
    const command = new QueryCommand({
      TableName: tableName,
      KeyConditionExpression: keyConditionExpression,
      ExpressionAttributeValues: marshall(expressionAttributeValues, {
        removeUndefinedValues: true,
      }),
      ...(options?.indexName && { IndexName: options.indexName }),
      ...(options?.filterExpression && { FilterExpression: options.filterExpression }),
      ...(options?.expressionAttributeNames &&
        Object.keys(options.expressionAttributeNames).length > 0 && {
          ExpressionAttributeNames: options.expressionAttributeNames,
        }),
    });
    const response = await this.dynamoDBClient.send(command);
    return response.Items ? response.Items.map((item) => unmarshall(item)) : [];
  }

  async queryPaginated(
    tableName: string,
    keyConditionExpression: string,
    expressionAttributeValues: Record<string, unknown>,
    options?: {
      limit?: number;
      scanIndexForward?: boolean;
      exclusiveStartKey?: Record<string, unknown> | null;
      indexName?: string;
      filterExpression?: string;
      expressionAttributeNames?: Record<string, string>;
    },
  ): Promise<{ items: any[]; lastEvaluatedKey: Record<string, unknown> | null }> {
    const command = new QueryCommand({
      TableName: tableName,
      KeyConditionExpression: keyConditionExpression,
      ExpressionAttributeValues: marshall(expressionAttributeValues, {
        removeUndefinedValues: true,
      }),
      ScanIndexForward: options?.scanIndexForward ?? true,
      ...(options?.indexName && { IndexName: options.indexName }),
      ...(options?.filterExpression && { FilterExpression: options.filterExpression }),
      ...(options?.expressionAttributeNames &&
        Object.keys(options.expressionAttributeNames).length > 0 && {
          ExpressionAttributeNames: options.expressionAttributeNames,
        }),
      ...(options?.limit != null && options.limit > 0 && { Limit: options.limit }),
      ...(options?.exclusiveStartKey != null &&
        Object.keys(options.exclusiveStartKey).length > 0 && {
          ExclusiveStartKey: marshall(options.exclusiveStartKey, { removeUndefinedValues: true }),
        }),
    });
    const response = await this.dynamoDBClient.send(command);
    const items = response.Items ? response.Items.map((item) => unmarshall(item)) : [];
    const lastEvaluatedKey = response.LastEvaluatedKey
      ? (unmarshall(response.LastEvaluatedKey) as Record<string, unknown>)
      : null;
    return { items, lastEvaluatedKey };
  }

  async scan(
    tableName: string,
    filterExpression?: string,
    expressionAttributeValues?: any,
    expressionAttributeNames?: any,
  ): Promise<any[]> {
    const command = new ScanCommand({
      TableName: tableName,
      FilterExpression: filterExpression,
      ExpressionAttributeValues: expressionAttributeValues
        ? marshall(expressionAttributeValues, { removeUndefinedValues: true })
        : undefined,
      ExpressionAttributeNames: expressionAttributeNames,
    });
    const response = await this.dynamoDBClient.send(command);
    return response.Items ? response.Items.map((item) => unmarshall(item)) : [];
  }
}
