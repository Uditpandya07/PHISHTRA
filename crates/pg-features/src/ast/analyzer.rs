//! AST-based behavioral execution tracing for JavaScript files.
//!
//! Parses and analyzes JavaScript ASTs to detect suspicious runtime behaviors
//! like keylogging without executing the script.

use serde::{Deserialize, Serialize};
use swc_common::{sync::Lrc, FileName, SourceMap};
use swc_ecma_parser::{lexer::Lexer, Parser, StringInput, Syntax};
use swc_ecma_ast::{Stmt, Expr, MemberProp, Lit, Callee, VarDeclOrExpr};

/// Local risk decision returned by AST analysis.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum RiskDecision {
    Allow,
    Block,
}

/// Parses a JavaScript source string and walks the AST to detect
/// `document.addEventListener` coupled with `KeyboardEvent` (keydown, keyup, keypress).
///
/// If parsing fails, it fails closed by returning `RiskDecision::Block`.
pub fn analyze_script(code: &str) -> RiskDecision {
    let cm: Lrc<SourceMap> = Default::default();
    let fm = cm.new_source_file(
        Lrc::new(FileName::Custom("input.js".to_string())),
        code.to_string(),
    );

    let lexer = Lexer::new(
        Syntax::default(),
        Default::default(),
        StringInput::from(&*fm),
        None,
    );

    let mut parser = Parser::new_from(lexer);
    let script = match parser.parse_script() {
        Ok(s) => s,
        Err(_) => return RiskDecision::Block, // Fail-Closed
    };

    // Walk the script statements
    for stmt in &script.body {
        if inspect_stmt(stmt) == RiskDecision::Block {
            return RiskDecision::Block;
        }
    }

    RiskDecision::Allow
}

fn inspect_stmt(stmt: &Stmt) -> RiskDecision {
    match stmt {
        Stmt::Expr(expr_stmt) => inspect_expr(&expr_stmt.expr),
        Stmt::Block(block_stmt) => {
            for s in &block_stmt.stmts {
                if inspect_stmt(s) == RiskDecision::Block {
                    return RiskDecision::Block;
                }
            }
            RiskDecision::Allow
        }
        Stmt::If(if_stmt) => {
            if inspect_expr(&if_stmt.test) == RiskDecision::Block
                || inspect_stmt(&if_stmt.cons) == RiskDecision::Block
            {
                return RiskDecision::Block;
            }
            if let Some(alt) = &if_stmt.alt {
                if inspect_stmt(alt) == RiskDecision::Block {
                    return RiskDecision::Block;
                }
            }
            RiskDecision::Allow
        }
        Stmt::For(for_stmt) => {
            if let Some(init) = &for_stmt.init {
                match init {
                    VarDeclOrExpr::Expr(e) => {
                        if inspect_expr(e) == RiskDecision::Block {
                            return RiskDecision::Block;
                        }
                    }
                    VarDeclOrExpr::VarDecl(vd) => {
                        for decl in &vd.decls {
                            if let Some(init_expr) = &decl.init {
                                if inspect_expr(init_expr) == RiskDecision::Block {
                                    return RiskDecision::Block;
                                }
                            }
                        }
                    }
                }
            }
            if let Some(test) = &for_stmt.test {
                if inspect_expr(test) == RiskDecision::Block {
                    return RiskDecision::Block;
                }
            }
            if let Some(update) = &for_stmt.update {
                if inspect_expr(update) == RiskDecision::Block {
                    return RiskDecision::Block;
                }
            }
            inspect_stmt(&for_stmt.body)
        }
        _ => RiskDecision::Allow,
    }
}

fn inspect_expr(expr: &Expr) -> RiskDecision {
    match expr {
        Expr::Call(call_expr) => {
            // Check if this is document.addEventListener(...)
            if let Callee::Expr(callee_expr) = &call_expr.callee {
                if let Expr::Member(member_expr) = &**callee_expr {
                    // Check object: document
                    let is_doc = if let Expr::Ident(ident) = &*member_expr.obj {
                        ident.sym.as_ref() == "document"
                    } else {
                        false
                    };

                    // Check property: addEventListener
                    let is_add_event_listener = match &member_expr.prop {
                        MemberProp::Ident(ident) => ident.sym.as_ref() == "addEventListener",
                        _ => false,
                    };

                    if is_doc && is_add_event_listener {
                        // Check arguments for KeyboardEvent type indicators (keydown, keyup, keypress)
                        if let Some(first_arg) = call_expr.args.first() {
                            if let Expr::Lit(Lit::Str(s)) = &*first_arg.expr {
                                let val = &*s.value;
                                if val == "keydown" || val == "keyup" || val == "keypress" {
                                    return RiskDecision::Block;
                                }
                            }
                        }
                    }
                }
            }

            // Inspect all arguments
            for arg in &call_expr.args {
                if inspect_expr(&arg.expr) == RiskDecision::Block {
                    return RiskDecision::Block;
                }
            }
            RiskDecision::Allow
        }
        Expr::Paren(paren_expr) => inspect_expr(&paren_expr.expr),
        Expr::Bin(bin_expr) => {
            if inspect_expr(&bin_expr.left) == RiskDecision::Block
                || inspect_expr(&bin_expr.right) == RiskDecision::Block
            {
                return RiskDecision::Block;
            }
            RiskDecision::Allow
        }
        Expr::Assign(assign_expr) => {
            if inspect_expr(&assign_expr.right) == RiskDecision::Block {
                return RiskDecision::Block;
            }
            RiskDecision::Allow
        }
        _ => RiskDecision::Allow,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_allow_normal_script() {
        let code = "console.log('hello world');";
        assert_eq!(analyze_script(code), RiskDecision::Allow);
    }

    #[test]
    fn test_block_keylogger() {
        let code = "document.addEventListener('keydown', function(e) { send(e.key); });";
        assert_eq!(analyze_script(code), RiskDecision::Block);
    }

    #[test]
    fn test_block_invalid_syntax_fail_closed() {
        let code = "document.addEventListener('keydown', function(e) {";
        assert_eq!(analyze_script(code), RiskDecision::Block);
    }
}
