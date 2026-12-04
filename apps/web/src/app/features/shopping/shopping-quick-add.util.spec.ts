import { parseQuickShoppingItem } from './shopping-quick-add.util';

describe('parseQuickShoppingItem', () => {
  it.each([
    ['молоко 2л', { name: 'молоко', qty: 2, unit: 'л' }],
    ['молоко 2 л', { name: 'молоко', qty: 2, unit: 'л' }],
    ['яйця 10', { name: 'яйця', qty: 10, unit: null }],
    ['Сир 0,5 кг', { name: 'Сир', qty: 0.5, unit: 'кг' }],
    ['хліб 2шт.', { name: 'хліб', qty: 2, unit: 'шт' }],
    ['2 пачки масла', { name: 'масла', qty: 2, unit: 'пач' }],
    ['3 банани', { name: 'банани', qty: 3, unit: null }],
  ])('reads "%s"', (input, expected) => {
    expect(parseQuickShoppingItem(input)).toEqual(expected);
  });

  it.each([
    ['Вітамін D3', 'Вітамін D3'],
    ['Сік 1000', 'Сік 1000'],
    ['Плінтус 2 метри', 'Плінтус 2 метри'],
    ['  підгузки   ', 'підгузки'],
  ])('keeps "%s" as a plain name', (input, name) => {
    expect(parseQuickShoppingItem(input)).toEqual({ name, qty: 1, unit: null });
  });
});
