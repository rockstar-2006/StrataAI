declare module "plotly.js-dist-min" {
  export function newPlot(
    root: HTMLElement,
    data: Plotly.Data[],
    layout?: Partial<Plotly.Layout>,
    config?: Record<string, unknown>
  ): Promise<unknown>;
}

declare namespace Plotly {
  export type Data = Record<string, unknown>;
  export type Layout = Record<string, unknown>;
}
