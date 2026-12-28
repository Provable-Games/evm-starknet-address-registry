// Resource scenarios use test-only setup; reports isolate the named registry call.
use crate::resource_helpers::{
    A, B, measure_check, measure_link, measure_lookup, measure_nonce, measure_rejected_link,
    measure_unlink,
};

#[test]
fn resource_link_first() {
    measure_link(None);
}
#[test]
fn resource_link_replace() {
    measure_link(Some(B));
}
#[test]
fn resource_link_bad_signature() {
    measure_rejected_link();
}
#[test]
fn resource_unlink() {
    measure_unlink();
}
#[test]
fn resource_check_linked() {
    measure_check(A);
}
#[test]
fn resource_check_other_account() {
    measure_check(B);
}
#[test]
fn resource_lookup() {
    measure_lookup();
}
#[test]
fn resource_nonce() {
    measure_nonce();
}
