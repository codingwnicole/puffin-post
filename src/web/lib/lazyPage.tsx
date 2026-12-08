import { lazy, Suspense, type ComponentType } from 'react'

export function lazyPage<Props extends object>(importFn: () => Promise<{ default: ComponentType<Props> }>) {
  const Component = lazy(importFn)
  return (props: Props) => (
    <Suspense fallback={null}>
      <Component {...props} />
    </Suspense>
  )
}
