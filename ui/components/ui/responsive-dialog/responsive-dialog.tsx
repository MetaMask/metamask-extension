import React, { ReactNode, ReactEventHandler, Ref } from 'react';

type Props = {
  children: ReactNode;
  dialogRef?: Ref<HTMLDialogElement>;
  onClose?: ReactEventHandler<HTMLDialogElement>;
};

export function ResponsiveDialog(props: Props) {
  const { children, dialogRef, onClose } = props;

  return (
    <dialog
      ref={dialogRef}
      className="dialog-modal mx-auto h-dvh max-h-dvh w-full border-0 bg-background-default p-0 text-default backdrop:transition-all backdrop:transition-discrete open:backdrop:opacity-100 starting:open:backdrop:opacity-0 md:h-auto md:max-h-[90vh] md:max-w-[480px] md:rounded-4xl md:border md:border-alternative md:bg-background-elevated1"
      onClose={onClose}
      // @ts-expect-error closedby missing in React types
      // eslint-disable-next-line react/no-unknown-property -- valid on <dialog>
      closedby="any"
    >
      {children}
    </dialog>
  );
}
