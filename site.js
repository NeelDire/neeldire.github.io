(function () {
  var reduce = false;
  try {
    reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (e) {}
  if (reduce) return;

  var blocks = document.querySelectorAll(".reveal");
  if (!blocks.length) return;

  function playTerminal(term) {
    if (!term || term.getAttribute("data-played") === "true") return;
    term.setAttribute("data-played", "true");
    var commands = term.querySelectorAll(".cmd");
    var start = 0;
    commands.forEach(function (command) {
      var text = command.textContent;
      command.textContent = "";
      window.setTimeout(function () {
        var index = 0;
        var timer = window.setInterval(function () {
          index += 1;
          command.textContent = text.slice(0, index);
          if (index >= text.length) window.clearInterval(timer);
        }, 18);
      }, start);
      start += text.length * 18 + 360;
    });
  }

  function show(block) {
    if (!block || block.getAttribute("data-shown") === "true") return;
    block.setAttribute("data-shown", "true");
    block.classList.remove("wait");
    block.classList.add("on");
    playTerminal(block.querySelector(".terminal"));
  }

  blocks.forEach(function (block) {
    block.classList.add("wait");
  });

  document.addEventListener("focusin", function (event) {
    var block = event.target.closest ? event.target.closest(".reveal") : null;
    if (block) show(block);
  });

  if (!("IntersectionObserver" in window)) {
    blocks.forEach(show);
    return;
  }

  var observer = new IntersectionObserver(
    function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        show(entry.target);
        observer.unobserve(entry.target);
      });
    },
    { threshold: 0.18, rootMargin: "0px 0px -6% 0px" }
  );

  blocks.forEach(function (block) {
    observer.observe(block);
  });

  window.setTimeout(function () {
    blocks.forEach(show);
  }, 8000);
})();
