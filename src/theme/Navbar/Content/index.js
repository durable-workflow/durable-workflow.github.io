import React from 'react';
import {useThemeConfig} from '@docusaurus/theme-common';
import {useNavbarMobileSidebar} from '@docusaurus/theme-common/internal';
import NavbarItem from '@theme/NavbarItem';
import NavbarColorModeToggle from '@theme/Navbar/ColorModeToggle';
import NavbarMobileSidebarToggle from '@theme/Navbar/MobileSidebar/Toggle';
import NavbarLogo from '@theme/Navbar/Logo';
import SearchBar from '@theme/SearchBar';

// One navigation bar for the whole site. Docusaurus keeps its native sidebar,
// locale routing and search; on narrow screens the items move into the drawer.
export default function NavbarContent() {
  const {navbar: {items}} = useThemeConfig();
  const mobileSidebar = useNavbarMobileSidebar();
  const key = item => item.type || item.href || item.to;
  const left = items.filter(item => item.position !== 'right');
  const right = items.filter(item => item.position === 'right');
  return (
    <div className="navbar__inner dw-global-navigation">
      <div className="navbar__items">
        {!mobileSidebar.disabled && <NavbarMobileSidebarToggle />}
        <NavbarLogo />
        {left.map(item => <NavbarItem key={key(item)} {...item} />)}
      </div>
      <div className="navbar__items navbar__items--right">
        <div className="dw-nav-search"><SearchBar /></div>
        {right.map(item => <NavbarItem key={key(item)} {...item} />)}
        <NavbarColorModeToggle />
      </div>
    </div>
  );
}
