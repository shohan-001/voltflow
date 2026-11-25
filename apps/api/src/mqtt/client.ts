import crypto from 'node:crypto';
import mqtt, { MqttClient, IClientOptions } from 'mqtt';
import { Logger } from 'pino';

export type MqttMessageHandler = (topic: string, payload: Buffer) => Promise<void> | void;

export interface VoltFlowMqttClientOptions {
  url: string;
  username?: string;
  password?: string;
  ca?: Buffer | string;
  logger?: any;
  onMessage?: MqttMessageHandler;
}

export class VoltFlowMqttClient {
  private client: MqttClient | null = null;
  private readonly options: VoltFlowMqttClientOptions;
  private readonly clientId: string;
  private isConnected = false;
  private messageHandlers: Set<MqttMessageHandler> = new Set();
  private isClosing = false;

  constructor(options: VoltFlowMqttClientOptions) {
    this.options = options;
    const randomHex = crypto.randomBytes(4).toString('hex');
    this.clientId = `voltflow-api-${randomHex}`;

    if (options.onMessage) {
      this.messageHandlers.add(options.onMessage);
    }
  }

  public get connected(): boolean {
    return this.isConnected && Boolean(this.client?.connected);
  }

  public get id(): string {
    return this.clientId;
  }

  public addMessageHandler(handler: MqttMessageHandler): () => void {
    this.messageHandlers.add(handler);
    return () => {
      this.messageHandlers.delete(handler);
    };
  }

  public connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const clientOptions: IClientOptions = {
        clientId: this.clientId,
        username: this.options.username,
        password: this.options.password,
        clean: true,
        keepalive: 30,
        reconnectPeriod: 2000,
        connectTimeout: 30000,
        // TLS certificate verification ALWAYS enforced
        rejectUnauthorized: true,
        ...(this.options.ca ? { ca: this.options.ca } : {}),
      };

      try {
        this.client = mqtt.connect(this.options.url, clientOptions);
      } catch (err) {
        return reject(err);
      }

      let initialConnectHandled = false;

      this.client.on('connect', () => {
        this.isConnected = true;
        this.options.logger?.info(
          { clientId: this.clientId, broker: this.options.url },
          'MQTT client connected to broker'
        );

        // Resubscribe on every connect event (including reconnections)
        this.subscribeTopics()
          .then(() => {
            if (!initialConnectHandled) {
              initialConnectHandled = true;
              resolve();
            }
          })
          .catch((subErr) => {
            this.options.logger?.error({ err: subErr }, 'Failed to subscribe to meter topics');
            if (!initialConnectHandled) {
              initialConnectHandled = true;
              resolve(); // Still resolve so server can boot
            }
          });
      });

      this.client.on('reconnect', () => {
        this.options.logger?.warn({ clientId: this.clientId }, 'MQTT client reconnecting...');
      });

      this.client.on('close', () => {
        this.isConnected = false;
        if (!this.isClosing) {
          this.options.logger?.warn({ clientId: this.clientId }, 'MQTT connection closed');
        }
      });

      this.client.on('offline', () => {
        this.isConnected = false;
        this.options.logger?.warn({ clientId: this.clientId }, 'MQTT client went offline');
      });

      this.client.on('error', (err) => {
        this.options.logger?.error({ err, clientId: this.clientId }, 'MQTT client error');
        if (!initialConnectHandled) {
          initialConnectHandled = true;
          // In test or non-production we don't necessarily crash immediately
          resolve();
        }
      });

      this.client.on('message', (topic, payload) => {
        try {
          for (const handler of this.messageHandlers) {
            try {
              const res = handler(topic, payload);
              if (res instanceof Promise) {
                res.catch((hErr) => {
                  this.options.logger?.error(
                    { topic, err: hErr instanceof Error ? hErr.message : String(hErr) },
                    'Error in async MQTT message handler'
                  );
                });
              }
            } catch (hErr) {
              this.options.logger?.error(
                { topic, err: hErr instanceof Error ? hErr.message : String(hErr) },
                'Error in sync MQTT message handler'
              );
            }
          }
        } catch (outerErr) {
          this.options.logger?.error(
            { topic, err: outerErr instanceof Error ? outerErr.message : String(outerErr) },
            'Fatal loop error in MQTT message dispatch'
          );
        }
      });
    });
  }

  private async subscribeTopics(): Promise<void> {
    if (!this.client || !this.client.connected) return;

    const subscriptions = [
      { topic: 'meters/+/telemetry', qos: 0 as const },
      { topic: 'meters/+/status', qos: 1 as const },
      { topic: 'meters/+/relay/state', qos: 0 as const },
    ];

    for (const sub of subscriptions) {
      await new Promise<void>((resolve, reject) => {
        this.client!.subscribe(sub.topic, { qos: sub.qos }, (err) => {
          if (err) return reject(err);
          resolve();
        });
      });
    }

    this.options.logger?.info('Successfully subscribed to meter telemetry, status, and relay state topics');
  }

  public async publish(
    topic: string,
    payload: string | Buffer,
    options?: { qos?: 0 | 1 | 2; retain?: boolean }
  ): Promise<void> {
    if (!this.client || !this.client.connected) {
      throw new Error(`Cannot publish to ${topic}: MQTT client is disconnected`);
    }

    return new Promise((resolve, reject) => {
      this.client!.publish(
        topic,
        payload,
        {
          qos: options?.qos ?? 0,
          retain: options?.retain ?? false,
        },
        (err) => {
          if (err) return reject(err);
          resolve();
        }
      );
    });
  }

  public async close(force = false): Promise<void> {
    this.isClosing = true;
    this.isConnected = false;
    if (!this.client) return;

    return new Promise((resolve) => {
      const shouldForce = force || !this.client?.connected;
      this.client!.end(shouldForce, {}, () => {
        this.options.logger?.info({ clientId: this.clientId }, 'MQTT client disconnected cleanly');
        resolve();
      });
    });
  }
}
