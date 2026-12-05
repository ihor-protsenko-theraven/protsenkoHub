export interface ToastMessage {
  id: number;
  text: string;
  kind: 'error' | 'success' | 'undo';
  role: 'alert' | 'status';
}
