import {
  BeforeSignHook,
  TransactionContainerType,
  TransactionMeta,
} from '@metamask/transaction-controller';
import { createProjectLogger } from '@metamask/utils';
import { TransactionControllerInitMessenger } from '../../../wallet-init/messengers/transaction-controller-messenger';
import { applyTransactionContainers } from '../containers/util';

const log = createProjectLogger('enforce-simulation-hook');

export class EnforceSimulationHook {
  readonly #messenger: TransactionControllerInitMessenger;

  readonly #canEnforce: (transactionMeta: TransactionMeta) => boolean;

  constructor({
    messenger,
    canEnforce,
  }: {
    messenger: TransactionControllerInitMessenger;
    canEnforce: (transactionMeta: TransactionMeta) => boolean;
  }) {
    this.#messenger = messenger;
    this.#canEnforce = canEnforce;
  }

  getBeforeSignHook(): BeforeSignHook {
    return this.#hook.bind(this);
  }

  async #hook(request: {
    transactionMeta: TransactionMeta;
  }): Promise<Awaited<ReturnType<BeforeSignHook>>> {
    const { transactionMeta } = request;
    const { containerTypes, txParamsOriginal } = transactionMeta;

    if (!containerTypes) {
      log('Skipping as no container types set');
      return {};
    }

    const hasEnforcedSimulations = containerTypes.includes(
      TransactionContainerType.EnforcedSimulations,
    );

    if (!hasEnforcedSimulations) {
      log('Skipping as user has not enabled enforced simulations');
      return {};
    }

    if (!txParamsOriginal) {
      log('Cannot find original transaction parameters');
      throw new Error('Original transaction parameters not found');
    }

    if (!this.#canEnforce(transactionMeta)) {
      log('Cannot enforce simulations as transaction is no longer enforceable');
      throw new Error('Transaction is not eligible for enforced simulations');
    }

    const { updateTransaction } = await applyTransactionContainers({
      isApproved: true,
      messenger: this.#messenger,
      transactionMeta,
      types: containerTypes,
    });

    return {
      updateTransaction,
    };
  }
}
