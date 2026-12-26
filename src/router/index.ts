import { createRouter, createWebHashHistory } from 'vue-router'

/** hash 路由：桌面与安卓里刷新 / 返回都不会请求到不存在的路径。 */
export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/home' },
    { path: '/home', name: 'home', component: () => import('@/views/Home.vue') },
    { path: '/practice', name: 'practice', component: () => import('@/views/Practice.vue') },
    { path: '/banks', name: 'banks', component: () => import('@/views/Banks.vue') },
    { path: '/banks/:id/edit', name: 'bank-edit', component: () => import('@/views/BanksEdit.vue') },
    { path: '/wrongbook', name: 'wrongbook', component: () => import('@/views/WrongBook.vue') },
    { path: '/stats', name: 'stats', component: () => import('@/views/Stats.vue') },
    { path: '/settings', name: 'settings', component: () => import('@/views/Settings.vue') },
  ],
})
