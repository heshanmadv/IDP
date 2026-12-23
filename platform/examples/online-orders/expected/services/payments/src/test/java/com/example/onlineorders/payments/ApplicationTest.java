package com.example.onlineorders.payments;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;

@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
class ApplicationTest {

  @LocalServerPort private int port;

  private HttpResponse<String> get(String path) throws Exception {
    var request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).build();
    return HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString());
  }

  @Test
  void answersRequests() throws Exception {
    assertEquals(200, get("/").statusCode());
    assertTrue(get("/").body().contains("online-orders-payments"));
  }

  @Test
  void healthChecksUsedByThePlatformWork() throws Exception {
    assertEquals(200, get("/actuator/health/liveness").statusCode());
    assertEquals(200, get("/actuator/health/readiness").statusCode());
  }
}
