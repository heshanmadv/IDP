package org.oldshop;

import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class ShopApplicationTests {

  @Test
  void sellsBooks() {
    assertTrue(new ShopApplication().products().contains("book"));
  }
}
