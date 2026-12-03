import { DefaultAzureCredential } from '@azure/identity';
import { ServiceBusClient } from '@azure/service-bus';

export class ServiceBusUtil {
	private readonly fullyQualifiedNamespace: string;
	private readonly credential: DefaultAzureCredential;

	constructor(fullyQualifiedNamespace: string, credential: DefaultAzureCredential = new DefaultAzureCredential()) {
		this.fullyQualifiedNamespace = fullyQualifiedNamespace;
		this.credential = credential;
	}

	public async sendMessage<T>(topicName: string, messages: T[]) {
		const client = new ServiceBusClient(this.fullyQualifiedNamespace, this.credential);
		if (messages.length == 0) {
			throw Error('Attempted to send 0 messages to the service bus. Please verify the messages being sent');
		}
		const sender = client.createSender(topicName);
		try {
			await sender.sendMessages(messages.map((message) => ({ body: message })));
		} finally {
			await sender.close();
			await client.close();
		}
	}
}
