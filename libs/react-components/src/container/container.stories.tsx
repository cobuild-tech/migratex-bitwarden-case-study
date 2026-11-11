import type { Meta, StoryObj } from "@storybook/react-vite";

import { Container as BitContainer } from "./container";

export default {
  title: "Component Library/Container",
  component: BitContainer,
} as Meta<typeof BitContainer>;

type Story = StoryObj<typeof BitContainer>;

/*
 * The Angular template leaves the first `<p>` unclosed (`...gravida.<p>`), so the browser parses an
 * extra empty paragraph before the second one. It is kept here for an identical render.
 */
export const Container: Story = {
  render: () => (
    <BitContainer>
      <p>
        Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed malesuada felis nulla,
        dignissim suscipit metus posuere vel. Duis eget porttitor arcu. Praesent tempor sodales nisi
        ut rhoncus. Curabitur vel enim eget est elementum finibus nec vitae erat. Duis dapibus,
        purus varius porttitor facilisis, justo nibh scelerisque tortor, consequat eleifend augue mi
        et nisi. Pellentesque convallis eget sem vitae malesuada. In hac habitasse platea dictumst.
        Suspendisse vulputate, neque in feugiat ultricies, mi diam malesuada tellus, at ultrices
        nisi enim nec nunc. Integer sapien mi, facilisis sed ultrices eget, dapibus sed velit.
        Aenean convallis nulla id lacus mattis gravida.
      </p>
      <p></p>

      <p>
        Etiam quis ipsum in risus euismod sagittis ac vel lorem. Donec eget mollis augue. Maecenas
        vitae libero ornare felis sagittis consequat et nec urna. Integer velit sapien, mollis non
        magna consectetur, laoreet placerat risus. Pellentesque bibendum ante in diam commodo
        imperdiet. Donec ante ligula, interdum eu facilisis non, commodo eu dolor. Cras rutrum
        imperdiet tortor eget finibus. Donec fringilla vitae libero sed tincidunt. Quisque nulla
        quam, consectetur et dictum sit amet, ultrices quis tortor. Cras lacinia, lacus sed
        venenatis luctus, risus odio ultricies lacus, eu lacinia sapien nisl vel augue. Nunc
        fermentum ac nisl at dictum. Nulla gravida, odio ut pellentesque commodo, sapien urna
        ultrices enim, ut euismod odio nisi ac justo. Pellentesque auctor erat sit amet semper
        convallis. In finibus enim in lorem commodo, id pretium ligula finibus. Cras vehicula nisl
        eget gravida dapibus.
      </p>
    </BitContainer>
  ),
};
