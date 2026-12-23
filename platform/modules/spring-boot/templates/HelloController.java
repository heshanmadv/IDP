package << service.javaPackage >>;

import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** An example. Replace it with your own code. */
@RestController
public class HelloController {

  @GetMapping("/")
  public Map<String, String> hello() {
    return Map.of("service", "<< service.fullName >>", "message", "Hello");
  }
}
