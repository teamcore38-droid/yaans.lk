import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, expect, test, vi } from 'vitest';
import ProductCard from '../../src/components/ProductCard.jsx';
import { useMarketplace } from '../../src/context/MarketplaceContext.jsx';

vi.mock('../../src/context/MarketplaceContext.jsx', () => ({ useMarketplace: vi.fn() }));
const product = { _id: 'spice', slug: 'ceylon-spice', title: 'Ceylon Spice',
  sellerName: 'Test Pantry', sellerDistrict: 'Kandy', priceLkr: 1000, compareAtPriceLkr: 2000,
  stock: 10, images: ['/brand/yaans-mark-dark.png'] };
let addToCart;
let toggleWishlist;
beforeEach(() => {
  addToCart = vi.fn(); toggleWishlist = vi.fn();
  useMarketplace.mockReturnValue({ addToCart, toggleWishlist, wishlistIds: [] });
});

test('out-of-stock products cannot be added to the cart', () => {
  render(<MemoryRouter><ProductCard product={{ ...product, stock: 0 }} /></MemoryRouter>);
  expect(screen.getByRole('button', { name: 'Buy Now' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Add to Cart' })).toBeDisabled();
  expect(addToCart).not.toHaveBeenCalled();
});

test('Buy Now opens checkout for the default option without adding to the cart', async () => {
  function Location() { return <output>{useLocation().pathname + useLocation().search}</output>; }
  render(<MemoryRouter><ProductCard product={{ ...product, variants: [{ values: [{ label: '250 g' }] }] }} /><Location /></MemoryRouter>);
  await userEvent.setup().click(screen.getByRole('button', { name: 'Buy Now' }));
  expect(screen.getByRole('status').textContent).toBe('/checkout?buyNow=spice&variant=250+g&quantity=1');
  expect(addToCart).not.toHaveBeenCalled();
  const cartButton = screen.getByRole('button', { name: 'Add to Cart' });
  expect(cartButton).toHaveTextContent('');
  expect(cartButton.querySelector('svg')).toBeInTheDocument();
});

test('cart and wishlist actions identify the selected product', async () => {
  render(<MemoryRouter><ProductCard product={product} /></MemoryRouter>);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Add to Cart' }));
  await user.click(screen.getByRole('button', { name: 'Toggle wishlist' }));
  expect(addToCart).toHaveBeenCalledWith(product);
  expect(toggleWishlist).toHaveBeenCalledWith('spice');
  expect(screen.getByText('-50% OFF')).toBeInTheDocument();
});

test('only priority product images request eager loading', () => {
  const { rerender } = render(<MemoryRouter><ProductCard product={product} /></MemoryRouter>);
  expect(screen.getByAltText('Ceylon Spice')).toHaveAttribute('loading', 'lazy');
  rerender(<MemoryRouter><ProductCard product={product} priority /></MemoryRouter>);
  expect(screen.getByAltText('Ceylon Spice')).toHaveAttribute('loading', 'eager');
});

test.each([false, true])('homemade tag accompanies the rating in compact=%s cards', compact => {
  render(<MemoryRouter><ProductCard product={{...product,isHomemade:true,rating:5,reviewCount:0,soldCount:25}} compact={compact}/></MemoryRouter>);
  const rating=screen.getByRole('group',{name:'Product rating'});
  const badge=screen.getByText('Homemade SL');
  expect(rating).toHaveTextContent('5');
  expect(rating).toHaveTextContent('(0)');
  expect(rating.parentElement).toContainElement(badge);
  expect(screen.getAllByText('Homemade SL')).toHaveLength(1);
  expect(screen.getByText('25 sold')).toBeVisible();
  expect(screen.getByText('-50% OFF')).toBeVisible();
});

test('regular products do not display the homemade tag',()=>{
  render(<MemoryRouter><ProductCard product={{...product,isHomemade:false}}/></MemoryRouter>);
  expect(screen.queryByText('Homemade SL')).not.toBeInTheDocument();
  expect(screen.getByRole('group',{name:'Product rating'})).toBeVisible();
});

test('mobile titles clamp to two lines without a reserved minimum height', () => {
  render(<MemoryRouter><ProductCard product={{ ...product, title: 'A very long product name that needs multiple lines on a narrow card' }} /></MemoryRouter>);
  const title = screen.getByText('A very long product name that needs multiple lines on a narrow card');
  expect(title).toHaveClass('line-clamp-2');
  expect(title).toHaveClass('sm:min-h-[2.5rem]');
  expect(title).not.toHaveClass('min-h-[2.5rem]');
});

test('seller location is not displayed on product cards', () => {
  render(<MemoryRouter><ProductCard product={{ ...product, sellerDistrict: 'Kandy' }} /></MemoryRouter>);
  expect(screen.getByText('Test Pantry')).toBeInTheDocument();
  expect(screen.queryByText('Kandy')).not.toBeInTheDocument();
});
